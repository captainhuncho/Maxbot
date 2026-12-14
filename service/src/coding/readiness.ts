import { artifactFor, type Snapshot } from './artifact.js'
import { testArtifact } from './sandbox.js'
import { configuredWorker } from '../providers/index.js'

/** Exercises the actual execution boundary before any paid worker call. */
export async function checkCodingSandbox() {
  const source = `const assert = require('node:assert/strict'); const fs = require('node:fs');
assert.equal(fs.existsSync('/var/run/docker.sock'), false);
assert.equal(fs.existsSync('/run/docker.sock'), false);
assert.equal(fs.existsSync('/etc/sudoers'), false);
assert.equal(fs.existsSync('/home'), false);
assert.equal(process.env.OPENAI_API_KEY, undefined);
assert.equal(process.env.ANTHROPIC_API_KEY, undefined);
assert.throws(() => fs.writeFileSync('/work/probe.cjs', 'changed'));
assert.deepEqual(Object.keys(require('node:os').networkInterfaces()).filter(n => n !== 'lo'), []);
console.log('maxbot-sandbox-ok');`
  const snapshot: Snapshot = { repo: 'internal-readiness-probe', base: 'internal-probe-v1', title: 'Sandbox readiness', request: 'Check the local sandbox.', criteria: ['Isolated execution'],
    files: ['probe.cjs'], editable: ['probe.cjs'], sources: { 'probe.cjs': '' }, modes: { 'probe.cjs': '100644' }, testArgv: ['node', 'probe.cjs'] }
  try {
    const result = await testArtifact(artifactFor(snapshot, [{ path: 'probe.cjs', content: source }]))
    return { ready: result.passed && result.output.trim() === 'maxbot-sandbox-ok', runner: 'bubblewrap' as const }
  } catch { return { ready: false, runner: 'bubblewrap' as const } }
}

export async function codingReadiness(env: NodeJS.ProcessEnv = process.env) {
  const sandbox = await checkCodingSandbox()
  const workers: Record<string, { configured: boolean }> = {}
  for (const role of ['pho', 'popo'] as const) {
    try {
      const provider = env[`COS_${role.toUpperCase()}_PROVIDER`] ?? env.COS_PROVIDER ?? 'codex-cli'
      const key = provider === 'openai' ? env.OPENAI_API_KEY : provider === 'anthropic' ? env.ANTHROPIC_API_KEY : undefined
      if (['openai', 'anthropic'].includes(provider) && !key?.trim()) throw new Error('Provider credential missing.')
      await configuredWorker(role, env); workers[role] = { configured: true }
    }
    catch { workers[role] = { configured: false } }
  }
  return { ready: sandbox.ready && Object.values(workers).every(w => w.configured), sandbox, workers,
    liveProviderValidated: false, note: 'Provider configuration is checked locally; no API request was made. Docker and sudo access are not required.' }
}
