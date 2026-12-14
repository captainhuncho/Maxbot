import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, symlinkSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/core/store.ts'
import { snapshotBrief, artifactFor, safePath, verifyArtifact } from '../src/coding/artifact.ts'
import { testArtifact } from '../src/coding/sandbox.ts'
import { exportPatch } from '../src/coding/export.ts'
import { runCodingJob, type CodingFactory } from '../src/coding/team.ts'
import type { CodeReview } from '../src/coding/store.ts'

function fixture() {
  const repo = mkdtempSync(join(tmpdir(), 'maxbot-code-fixture-'))
  const git = (...args: string[]) => execFileSync('/usr/bin/git', args, { cwd: repo, encoding: 'utf8', env: { ...process.env,
    GIT_AUTHOR_NAME: 'Test Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Test Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' } })
  git('init', '-q')
  writeFileSync(join(repo, 'sum.cjs'), 'exports.sum = (a, b) => a - b\n')
  writeFileSync(join(repo, 'sum.test.cjs'), "const assert = require('node:assert/strict'); assert.equal(require('./sum.cjs').sum(2, 3), 5)\n")
  chmodSync(join(repo, 'sum.cjs'), 0o755)
  symlinkSync('/etc/passwd', join(repo, 'link'))
  git('add', '.'); git('commit', '-qm', 'Fixture')
  const snapshot = snapshotBrief({ repo, title: 'Fix sum', request: 'Correct addition.', criteria: ['Adds two numbers'],
    files: ['sum.cjs', 'sum.test.cjs'], editable: ['sum.cjs'], testArgv: ['node', 'sum.test.cjs'] })
  const artifact = artifactFor(snapshot, [{ path: 'sum.cjs', content: 'exports.sum = (a, b) => a + b\n' }])
  return { repo, git, snapshot, artifact }
}
const evidence: typeof testArtifact = async a => ({ artifactId: a.id, passed: true, exitCode: 0, stopped: false, output: 'fixture transport', runner: 'bubblewrap', argv: a.snapshot.testArgv })
const reviewFor = (id: string): CodeReview => ({ artifactId: id, verdict: 'pass', checks: [{ criterion: 0, passed: true, evidence: 'sum.cjs returns a + b; Sam reports passing addition check.' }], security: { passed: true, evidence: 'Only arithmetic changed; no new I/O or permissions.' } })
function workers(invalid = false): CodingFactory {
  return async role => ({ providerName: role, model: 'fixture', provider: { start(session) {
    assert.equal(session.tools.length, 1)
    const context = JSON.parse(session.input)
    assert.equal(context.repo, undefined)
    let sent = false
    return { next: async () => {
      if (sent) return { status: 'complete', text: 'Finished', calls: [] }
      sent = true
      const input = role === 'pho' ? { edits: [{ path: invalid ? '../escape' : 'sum.cjs', content: 'exports.sum = (a, b) => a + b\n' }] } : reviewFor(context.artifactId)
      return { status: 'tools', text: '', calls: [{ id: 'handoff', name: 'submit_handoff', input }] }
    } }
  } } })
}

test('snapshot pins committed regular files; rejects traversal, secret paths, symlinks and out-of-scope edits', () => {
  const { repo, snapshot, artifact } = fixture()
  writeFileSync(join(repo, 'sum.cjs'), 'uncommitted work')
  assert.equal(snapshotBrief(snapshot).sources['sum.cjs'], snapshot.sources['sum.cjs'])
  for (const path of ['../escape', '/etc/passwd', '.env', 'a/../b', '.git/config', 'secrets/key', 'private.key']) assert.throws(() => safePath(path))
  assert.throws(() => snapshotBrief({ ...snapshot, files: ['link'], editable: ['link'] }), /regular file/)
  assert.throws(() => artifactFor(snapshot, [{ path: 'sum.test.cjs', content: '' }]), /source scope/)
  assert.throws(() => artifactFor(snapshot, [{ path: 'sum.cjs', content: snapshot.sources['sum.cjs'] }]), /empty/)
  assert.throws(() => verifyArtifact({ ...artifact, edits: [{ path: 'sum.cjs', content: 'different' }] }), /identity/)
})

test('coding team persists exact test/review evidence and requires local owner acceptance', async () => {
  const { snapshot, repo } = fixture(); const dir = mkdtempSync(join(tmpdir(), 'maxbot-code-store-'))
  const store = createStore(dir); const job = store.createCodingJob(snapshot)
  const final = await runCodingJob(store, job.id, workers(), evidence)
  assert.equal(final.state, 'awaiting_owner'); assert.equal(final.workers?.popo.provider, 'popo')
  assert.equal(store.tasks()[0].status, 'waiting')
  assert.throws(() => store.updateTask(job.taskId, { status: 'done' }), /Workflow/)
  assert.throws(() => store.startRun({ taskId: job.taskId, channel: 'cli', provider: 'x', model: 'x' }), /specialist/)
  assert.throws(() => store.acceptCodingJob(job.id, 'stale'), /exact/)
  assert.equal(readFileSync(join(repo, 'sum.cjs'), 'utf8'), snapshot.sources['sum.cjs'])
  store.close()
  const reopened = createStore(dir)
  assert.equal(reopened.acceptCodingJob(job.id, final.artifact!.id).state, 'done')
  assert.equal(reopened.tasks()[0].status, 'done'); reopened.close()
})

test('test failure, missing handoff and invalid edits cannot reach acceptance', async () => {
  for (const mode of ['test-fail', 'invalid', 'no-handoff']) {
    const { snapshot } = fixture(); const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-code-fail-')))
    const job = store.createCodingJob(snapshot)
    const noHandoff: CodingFactory = async () => ({ providerName: 'test', model: 'test', provider: { start: () => ({ next: async () => ({ status: 'complete', text: 'Done', calls: [] }) }) } })
    const result = await runCodingJob(store, job.id, mode === 'no-handoff' ? noHandoff : workers(mode === 'invalid'), async a => ({ ...await evidence(a), passed: false, exitCode: 1 }))
    assert.equal(result.state, 'blocked'); assert.throws(() => store.acceptCodingJob(job.id, result.artifact?.id ?? ''), /exact/)
    if (mode === 'test-fail') { assert.equal(result.review?.verdict, 'pass'); assert.equal(result.reason, 'Sam checks did not pass.') }
    store.close()
  }
})

test('concurrent clients, altered evidence and interrupted workers cannot bypass transitions', () => {
  const { snapshot, artifact } = fixture(); let time = Date.now()
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-code-race-')); const a = createStore(dir, () => time); const b = createStore(dir, () => time)
  const job = a.createCodingJob(snapshot); const { run } = a.claimCodingJob(job.id, { pho: { provider: 'test', model: 'test' } })
  assert.throws(() => b.claimCodingJob(job.id, { pho: { provider: 'test', model: 'test' } }), /claimed/)
  assert.throws(() => a.finishCodeReview(job.id, run.id, reviewFor(artifact.id)), /wrong stage/)
  a.saveCodeArtifact(job.id, run.id, artifact)
  assert.throws(() => a.saveCodeTests(job.id, run.id, { artifactId: 'wrong', passed: true, exitCode: 0, stopped: false, output: '', runner: 'bubblewrap', argv: snapshot.testArgv }), /match/)
  a.saveCodeTests(job.id, run.id, { artifactId: artifact.id, passed: true, exitCode: 0, stopped: false, output: '', runner: 'bubblewrap', argv: snapshot.testArgv })
  assert.throws(() => a.finishCodeReview(job.id, run.id, { ...reviewFor(artifact.id), security: { passed: false, evidence: 'Concern' } }), /consistent/)
  time += 120001
  assert.equal(b.codingJob(job.id).state, 'blocked')
  assert.throws(() => a.finishCodeReview(job.id, run.id, reviewFor(artifact.id)), /stale/)
  assert.equal(a.runs()[0].status, 'interrupted'); a.close(); b.close()
})

test('exported patch applies to the pinned source without touching the original workspace', () => {
  const { repo, git, snapshot, artifact } = fixture(); const path = join(repo, 'change.patch')
  exportPatch(artifact, path)
  git('apply', '--check', path)
  assert.match(readFileSync(path, 'utf8'), /100755/)
  assert.equal(readFileSync(join(repo, 'sum.cjs'), 'utf8'), snapshot.sources['sum.cjs'])
  assert.throws(() => exportPatch(artifact, path), /EEXIST/)
})

let sandboxAvailable = true
try { execFileSync('/usr/bin/bwrap', ['--unshare-all', '--unshare-user', '--disable-userns', '--ro-bind', '/usr', '/usr', '--ro-bind', '/lib', '/lib', '--ro-bind', '/lib64', '/lib64', '/usr/bin/true'], { stdio: 'ignore' }) } catch { sandboxAvailable = false }
test('real sandbox runs checks with no host home, inherited credentials, network or writable source', { skip: !sandboxAvailable && process.env.MAXBOT_REQUIRE_SANDBOX !== '1' }, async () => {
  const { snapshot, artifact } = fixture()
  const result = await testArtifact(artifact)
  assert.equal(result.passed, true, result.output)
  const testSource = `const assert = require('node:assert/strict'); const fs = require('node:fs');
assert.equal(process.env.MAXBOT_SANDBOX_SENTINEL, undefined);
assert.equal(fs.existsSync('/home/maxwell'), false);
assert.throws(() => fs.writeFileSync('/work/sum.cjs', 'changed'));
assert.deepEqual(Object.keys(require('node:os').networkInterfaces()).filter(n => n !== 'lo'), []);
assert.equal(require('./sum.cjs').sum(2, 3), 5);`
  process.env.MAXBOT_SANDBOX_SENTINEL = 'must-not-inherit'
  try {
    const isolated = artifactFor({ ...snapshot, sources: { ...snapshot.sources, 'sum.test.cjs': testSource } }, artifact.edits)
    assert.equal((await testArtifact(isolated)).passed, true)
    const failure = artifactFor(snapshot, [{ path: 'sum.cjs', content: 'exports.sum = () => 99\n' }])
    assert.equal((await testArtifact(failure)).passed, false)
    const noisy = artifactFor({ ...snapshot, testArgv: ['node', '-e', "process.stdout.write('x'.repeat(100000))"] }, artifact.edits)
    const capped = await testArtifact(noisy)
    assert.equal(capped.passed, false); assert.equal(capped.stopped, true)
    assert.ok(Buffer.byteLength(capped.output) <= 65536)
  } finally { delete process.env.MAXBOT_SANDBOX_SENTINEL }
})


test('coding CLI creates and reads a job without model credentials and refuses premature acceptance/export', () => {
  const { repo, snapshot } = fixture(); const dir = mkdtempSync(join(tmpdir(), 'maxbot-code-cli-'))
  const brief = join(repo, 'brief.json'); writeFileSync(brief, JSON.stringify(snapshot))
  const cli = (...args: string[]) => execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
    cwd: process.cwd(), encoding: 'utf8', env: { PATH: process.env.PATH, DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const job = JSON.parse(cli('code-create', brief))
  assert.equal(JSON.parse(cli('code-show', job.id)).state, 'queued')
  assert.throws(() => cli('code-accept', job.id, 'invented'))
  assert.throws(() => cli('code-export', job.id, join(repo, 'too-early.patch')))
})

test('readiness and offline pilot exercise the complete real sandbox pipeline without credentials', { skip: !sandboxAvailable && process.env.MAXBOT_REQUIRE_SANDBOX !== '1' }, async () => {
  const { codingReadiness } = await import('../src/coding/readiness.ts')
  const { runOfflinePilot } = await import('../src/coding/pilot.ts')
  const report = await codingReadiness({})
  assert.equal(report.sandbox.ready, true)
  assert.equal(report.ready, false)
  assert.equal(report.workers.pho.configured, false)
  assert.equal(report.liveProviderValidated, false)
  const parent = mkdtempSync(join(tmpdir(), 'maxbot-pilot-test-'))
  const output = join(parent, 'evidence')
  const pilot = await runOfflinePilot(output)
  assert.equal(pilot.testsPassed, true); assert.equal(pilot.patchApplies, true)
  assert.equal(pilot.state, 'awaiting_owner'); assert.equal(pilot.ownerAccepted, false)
  assert.equal(pilot.liveModelCalls, 0)
  const saved = createStore(pilot.stateDirectory)
  assert.equal(saved.codingJob(pilot.jobId).workers?.pho.provider, 'offline-fixture')
  assert.equal(saved.tasks()[0].status, 'waiting')
  saved.close()
  await assert.rejects(runOfflinePilot(output), /EEXIST/)
  assert.equal(JSON.parse(readFileSync(join(output, 'report.json'), 'utf8')).jobId, pilot.jobId)
})
