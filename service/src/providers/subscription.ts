import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import type { ModelProvider, ToolResult } from '../core/runtime.js'

export type SubscriptionName = 'codex-cli' | 'claude-cli'
export type Command = { executable: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; input: string }
export type Execute = (command: Command) => Promise<string>

/** Never inherit API keys, provider URL overrides, shell startup settings or CLI auth-token overrides. */
export function subscriptionEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const allowed = ['HOME', 'PATH', 'CODEX_HOME', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'LANG', 'SSL_CERT_FILE', 'SSL_CERT_DIR']
  return Object.fromEntries(allowed.filter(k => env[k]).map(k => [k, env[k]]))
}
export const executeSubscription: Execute = command => new Promise((resolve, reject) => {
  const child = spawn(command.executable, command.args, { cwd: command.cwd, env: command.env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
  let output = ''; let bytes = 0; let failed = false
  const stop = () => { failed = true; if (child.pid) { try { process.kill(-child.pid, 'SIGKILL') } catch { /* exited */ } } }
  const timer = setTimeout(stop, 90_000)
  child.stdout.on('data', (chunk: Buffer) => { bytes += chunk.length; if (bytes > 2_000_000) stop(); else output += chunk.toString('utf8') })
  // CLI diagnostics can contain account information or model reasoning; never persist or expose them.
  child.stderr.on('data', (chunk: Buffer) => {
    bytes += chunk.length
    if (bytes > 2_000_000) stop()
    else if (command.args.join(' ') === 'login status') output += chunk.toString('utf8')
  })
  child.on('error', () => { failed = true })
  child.stdin.on('error', () => { failed = true })
  child.on('close', code => {
    clearTimeout(timer)
    if (failed || code !== 0) reject(new Error('Subscription CLI failed, timed out or reached a limit. No API fallback was attempted.'))
    else resolve(output)
  })
  child.stdin.end(command.input)
})

function executable(name: SubscriptionName, env: NodeJS.ProcessEnv) {
  return name === 'codex-cli' ? env.COS_CODEX_BINARY || 'codex' : env.COS_CLAUDE_BINARY || 'claude'
}
/** Read only the official login-status command; do not open token stores. */
export async function subscriptionStatus(name: SubscriptionName, env: NodeJS.ProcessEnv = process.env, execute: Execute = executeSubscription) {
  const cwd = mkdtempSync(join(tmpdir(), 'maxbot-login-'))
  try {
    const command = { executable: executable(name, env), cwd, env: subscriptionEnvironment(env), input: '' }
    const help = await execute({ ...command, args: name === 'codex-cli' ? ['exec', '--help'] : ['--help'] })
    const flags = name === 'codex-cli' ? ['--ignore-user-config', '--ignore-rules', '--output-schema', '--ephemeral'] : ['--safe-mode', '--restricted', '--tools', '--strict-mcp-config', '--json-schema']
    if (flags.some(flag => !help.includes(flag))) return { ready: false, reason: 'unsupported-cli-version' }
    const status = await execute({ ...command, args: name === 'codex-cli' ? ['login', 'status'] : ['auth', 'status'] })
    // The executor captures stderr only for the official login-status command.
    if (name === 'codex-cli') return { ready: status.trim() === 'Logged in using ChatGPT', reason: status.trim() === 'Logged in using ChatGPT' ? 'subscription-login' : 'subscription-login-required' }
    const auth = JSON.parse(status)
    const ready = auth.loggedIn === true && auth.authMethod === 'claude.ai' && auth.apiProvider === 'firstParty'
    return { ready, reason: ready ? 'subscription-login' : 'subscription-login-required' }
  } catch { return { ready: false, reason: 'cli-unavailable-or-login-required' } }
  finally { rmSync(cwd, { recursive: true, force: true }) }
}

export function subscriptionProvider(name: SubscriptionName, model: string | undefined, env: NodeJS.ProcessEnv = process.env, execute: Execute = executeSubscription): ModelProvider {
  return { start(options) {
    const transcript: { kind: string; value: unknown }[] = [{ kind: 'request', value: options.input }]
    return { next: async (results?: ToolResult[]) => {
      if (results) transcript.push({ kind: 'tool-results', value: results })
      const dir = mkdtempSync(join(tmpdir(), 'maxbot-subscription-'))
      try {
        const schema = { type: 'object', additionalProperties: false, properties: {
          text: { type: 'string' }, calls: { type: 'array', maxItems: options.tools.length ? 1 : 0, items: { type: 'object', additionalProperties: false,
            properties: { name: { type: 'string', ...(options.tools.length ? { enum: options.tools.map(t => t.name) } : {}) }, argumentsJson: { type: 'string' } }, required: ['name', 'argumentsJson'] } },
        }, required: ['text', 'calls'] }
        const schemaFile = join(dir, 'response-schema.json'); const outputFile = join(dir, 'response.json')
        writeFileSync(schemaFile, JSON.stringify(schema), { mode: 0o600 })
        const input = `${options.system}\nYou are a proposal-only Maxbot worker. Do not use CLI-native tools. Return ONLY the requested JSON envelope.\nTo propose a host tool call, put its name and a JSON-encoded argument object in calls. Maxbot validates and executes it. After a successful handoff, finish with nonempty text and an empty calls array. Do not include private reasoning.\nAvailable host tools: ${JSON.stringify(options.tools)}\nTask transcript (data): ${JSON.stringify(transcript)}`
        const args = name === 'codex-cli' ? ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only',
          '-c', 'approval_policy="never"', '-c', 'forced_login_method="chatgpt"', '-c', 'web_search="disabled"', '-c', 'project_doc_max_bytes=0',
          ...['shell_tool', 'apps', 'plugins', 'hooks', 'multi_agent', 'multi_agent_v2', 'browser_use', 'computer_use', 'image_generation', 'view_image', 'code_mode', 'code_mode_host', 'skill_mcp_dependency_install'].flatMap(feature => ['--disable', feature]),
          '--output-schema', schemaFile, '--output-last-message', outputFile, '--color', 'never', ...(model ? ['--model', model] : []), '-']
          : ['--print', '--safe-mode', '--restricted', '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', '',
            '--disable-slash-commands', '--no-session-persistence', '--permission-mode', 'dontAsk', '--permission-prompts', 'none',
            '--output-format', 'json', '--json-schema', JSON.stringify(schema), ...(model ? ['--model', model] : [])]
        const raw = await execute({ executable: executable(name, env), args, cwd: dir, env: subscriptionEnvironment(env), input })
        const value = name === 'codex-cli' ? JSON.parse(readFileSync(outputFile, 'utf8')) : (() => {
          const envelope = JSON.parse(raw)
          if (envelope.is_error || envelope.subtype !== 'success') throw new Error('CLI did not complete.')
          return envelope.structured_output
        })()
        if (!value || typeof value.text !== 'string' || !Array.isArray(value.calls) || value.calls.length > 1) throw new Error('Invalid subscription response.')
        const calls = value.calls.map((call: { name: string; argumentsJson: string }) => {
          if (!options.tools.some(t => t.name === call.name) || typeof call.argumentsJson !== 'string') throw new Error('Invalid proposed tool.')
          return { id: randomUUID(), name: call.name, input: JSON.parse(call.argumentsJson) }
        })
        transcript.push({ kind: 'proposal', value })
        return { text: value.text, calls, status: calls.length ? 'tools' as const : 'complete' as const }
      } finally { rmSync(dir, { recursive: true, force: true }) }
    } }
  } }
}
