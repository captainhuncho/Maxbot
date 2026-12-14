import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { subscriptionEnvironment, subscriptionProvider, subscriptionStatus, type Execute } from '../src/providers/subscription.ts'
import { configuredProvider } from '../src/providers/index.ts'
import { runTurn } from '../src/core/runtime.ts'

const tool = { name: 'submit_handoff', description: 'Submit content', parameters: { type: 'object' as const, properties: { content: { type: 'string' } }, required: ['content'] } }
test('subscription CLI environment excludes API billing credentials and host overrides', () => {
  const env = subscriptionEnvironment({ HOME: '/test', PATH: '/bin', OPENAI_API_KEY: 'secret', ANTHROPIC_API_KEY: 'secret', ANTHROPIC_BASE_URL: 'wrong', CLAUDE_CODE_OAUTH_TOKEN: 'secret', NODE_OPTIONS: 'bad', BASH_ENV: 'bad', CODEX_API_KEY: 'secret' })
  assert.deepEqual(env, { HOME: '/test', PATH: '/bin' })
})
test('subscription adapters route proposals through host validation without CLI tool access', async () => {
  for (const name of ['codex-cli', 'claude-cli'] as const) {
    let turns = 0; let executed = 0
    const execute: Execute = async command => {
      assert.equal(command.env.OPENAI_API_KEY, undefined)
      assert.ok(!command.args.includes('--dangerously-skip-permissions'))
      const value = ++turns === 1 ? { text: '', calls: [{ name: 'submit_handoff', argumentsJson: '{"content":"draft"}' }] } : { text: 'Complete', calls: [] }
      if (turns === 2) assert.match(command.input, /host accepted/)
      if (name === 'codex-cli') {
        assert.ok(command.args.includes('--ignore-user-config')); assert.ok(command.args.includes('shell_tool'))
        assert.ok(command.args.includes('forced_login_method="chatgpt"')); assert.ok(command.args.includes('read-only'))
        writeFileSync(command.args[command.args.indexOf('--output-last-message') + 1], JSON.stringify(value))
        return 'not used'
      }
      assert.equal(command.args[command.args.indexOf('--tools') + 1], '')
      assert.ok(command.args.includes('--safe-mode')); assert.ok(command.args.includes('--strict-mcp-config'))
      return JSON.stringify({ subtype: 'success', is_error: false, structured_output: value })
    }
    const result = await runTurn({ provider: subscriptionProvider(name, undefined, { OPENAI_API_KEY: 'ignored' }, execute), system: 'Task', input: 'Brief', tools: [tool], effort: 'low', execute: async () => { executed++; return 'host accepted' } })
    assert.equal(result.status, 'completed'); assert.equal(executed, 1); assert.equal(turns, 2)
  }
})
test('CLI failures, malformed output and unknown tool proposals never invoke host tools', async () => {
  for (const response of ['failure', 'malformed', 'unknown']) {
    let executed = 0
    const execute: Execute = async () => {
      if (response === 'failure') throw new Error('test failure')
      return response === 'malformed' ? 'not json' : JSON.stringify({ subtype: 'success', structured_output: { text: '', calls: [{ name: 'shell', argumentsJson: '{}' }] } })
    }
    await assert.rejects(runTurn({ provider: subscriptionProvider('claude-cli', undefined, {}, execute), system: '', input: '', tools: [tool], effort: 'low', execute: async () => { executed++; return '' } }))
    assert.equal(executed, 0)
  }
})
test('login readiness rejects API authentication and unsupported CLI versions', async () => {
  const help = '--ignore-user-config --ignore-rules --output-schema --ephemeral --safe-mode --restricted --tools --strict-mcp-config --json-schema'
  for (const name of ['codex-cli', 'claude-cli'] as const) {
    const status = await subscriptionStatus(name, {}, async command => command.args.includes('--help') ? help : name === 'codex-cli' ? 'Logged in using an API key' : '{"loggedIn":true,"authMethod":"api_key","apiProvider":"firstParty"}')
    assert.equal(status.ready, false)
    assert.equal((await subscriptionStatus(name, {}, async () => 'old version')).reason, 'unsupported-cli-version')
  }
})
test('API billing requires explicit owner configuration even when a key is present', async () => {
  for (const provider of ['openai', 'anthropic']) {
    await assert.rejects(configuredProvider({ COS_PROVIDER: provider, OPENAI_API_KEY: 'unused', ANTHROPIC_API_KEY: 'unused', COS_MODEL: 'test' }), /API billing is disabled/)
  }
})
