import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createStore } from '../core/store.js'
import { snapshotBrief } from './artifact.js'
import { exportPatch } from './export.js'
import { runCodingJob, type CodingFactory } from './team.js'
import { configuredWorker } from '../providers/index.js'
import { checkCodingSandbox } from './readiness.js'

/** Explicit fixture providers, real execution and persistence. Never a substitute for live-model validation. */
export const runOfflinePilot = (destination: string) => runPilot(destination)
export async function runSubscriptionPilot(destination: string, env: NodeJS.ProcessEnv = process.env) {
  for (const role of ['PHO', 'POPO']) {
    const provider = env[`COS_${role}_PROVIDER`] ?? env.COS_PROVIDER ?? 'codex-cli'
    if (!['codex-cli', 'claude-cli'].includes(provider)) throw new Error('Live pilot requires subscription CLI providers. API billing is not allowed.')
  }
  return runPilot(destination, env)
}
async function runPilot(destination: string, liveEnv?: NodeJS.ProcessEnv) {
  if (!(await checkCodingSandbox()).ready) throw new Error('Bubblewrap readiness failed; pilot stopped without fallback.')
  const output = resolve(destination)
  mkdirSync(output, { mode: 0o700 }) // Exclusive: preserve any existing directory and its evidence.
  const repo = mkdtempSync(join(tmpdir(), 'maxbot-pilot-'))
  const store = createStore(join(output, 'state'))
  try {
    const git = (...args: string[]) => execFileSync('/usr/bin/git', args, { cwd: repo, encoding: 'utf8', env: {
      PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_AUTHOR_NAME: 'Offline Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Offline Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    }, stdio: ['ignore', 'pipe', 'pipe'] })
    git('init', '-q')
    const original = 'exports.sum = (a, b) => a - b\n'
    writeFileSync(join(repo, 'sum.cjs'), original)
    writeFileSync(join(repo, 'sum.test.cjs'), "const assert = require('node:assert/strict'); const {sum} = require('./sum.cjs'); assert.equal(sum(2,3),5); assert.equal(sum(-2,3),1); console.log('addition checks passed');\n")
    git('add', 'sum.cjs', 'sum.test.cjs'); git('commit', '-qm', 'Offline pilot fixture')
    const job = store.createCodingJob(snapshotBrief({ repo, title: liveEnv ? 'Subscription coding pilot' : 'Offline coding pilot', request: 'Correct addition without changing tests.', criteria: ['Adds positive and mixed-sign numbers'],
      files: ['sum.cjs', 'sum.test.cjs'], editable: ['sum.cjs'], testArgv: ['node', 'sum.test.cjs'] }))
    const fixtures: CodingFactory = async role => ({ providerName: 'offline-fixture', model: 'scripted-not-a-model', provider: { start(session) {
      const context = JSON.parse(session.input)
      let sent = false
      return { next: async () => {
        if (sent) return { status: 'complete', text: 'Offline fixture handoff complete.', calls: [] }
        sent = true
        const input = role === 'pho' ? { edits: [{ path: 'sum.cjs', content: 'exports.sum = (a, b) => a + b\n' }] } : {
          artifactId: context.artifactId, verdict: context.tests.passed ? 'pass' : 'block',
          checks: [{ criterion: 0, passed: context.tests.passed, evidence: 'Scripted fixture assessment: addition implementation and Sam exit status checked. This is not a model review.' }],
          security: { passed: true, evidence: 'Fixture-only assessment: the prescribed edit changes subtraction to addition.' },
        }
        return { status: 'tools', text: '', calls: [{ id: 'fixture-handoff', name: 'submit_handoff', input }] }
      } }
    } } })
    let liveModelCalls = 0
    const workers: CodingFactory = liveEnv ? async role => {
      const worker = await configuredWorker(role, liveEnv)
      return { ...worker, provider: { start(options) {
        const session = worker.provider.start(options)
        return { next: async results => { liveModelCalls++; return session.next(results) } }
      } } }
    } : fixtures
    const final = await runCodingJob(store, job.id, workers)
    if (final.state !== 'awaiting_owner' || !final.artifact) throw new Error('Offline pipeline failed; inspect the saved state.')
    const patch = join(output, 'change.patch')
    exportPatch(final.artifact, patch); git('apply', '--check', patch)
    if (readFileSync(join(repo, 'sum.cjs'), 'utf8') !== original) throw new Error('Pilot source unexpectedly changed.')
    const report = { mode: liveEnv ? 'live-subscription' : 'offline-fixture', liveModelCalls, workers: final.workers, jobId: final.id, artifactId: final.artifact.id, state: final.state,
      testsPassed: final.tests?.passed, patchApplies: true, originalSourceUnchanged: true, ownerAccepted: false, dockerUsed: false, sudoUsed: false,
      patch, stateDirectory: join(output, 'state'), note: liveEnv ? 'Pho and Popo used subscription CLI sessions. Sam ran real Bubblewrap tests. No owner acceptance, repository publication or deployment occurred.' : 'Pho and Popo are scripted fixtures. Sam executes real tests in Bubblewrap. No owner acceptance, repository publication or deployment occurred.' }
    writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    return report
  } finally { store.close(); rmSync(repo, { recursive: true, force: true }) }
}
