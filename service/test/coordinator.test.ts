import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createStore } from '../src/core/store.ts'
import { registerProject, createTeamCodingJob, dispatchTeamJob, workTeamOnce, teamBrief } from '../src/coordinator/team.ts'

function fixture() {
  const repo = mkdtempSync(join(tmpdir(), 'maxbot-coordinator-'))
  const git = (...args: string[]) => execFileSync('/usr/bin/git', args, { cwd: repo, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' } })
  git('init', '-q'); writeFileSync(join(repo, 'value.cjs'), 'module.exports = 1\n'); git('add', '.'); git('commit', '-qm', 'Fixture')
  return { repo, files: ['value.cjs'], editable: ['value.cjs'], testArgv: ['node', 'value.cjs'] }
}

test('Ted coding jobs inherit owner scope; unknown projects and changed scope cannot execute', async () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-team-store-')))
  const scope = fixture(); registerProject(store, 'demo', scope)
  assert.throws(() => createTeamCodingJob(store, 'unknown', 'Fix', 'Fix', ['Pass']), /registered/)
  const job = createTeamCodingJob(store, 'demo', 'Fix value', 'Change the value', ['Return two'])
  assert.deepEqual(job.snapshot.testArgv, scope.testArgv)
  const contract = teamBrief(store).tasks.find(t => t.id === job.taskId)
  assert.ok(contract && "contract" in contract)
  assert.equal(contract.contract?.goal, "Change the value")
  assert.equal(contract.contract?.criteria[0].requirement, "Return two")
  assert.equal(contract.contract?.readyForOwnerAcceptance, false)
  const dispatch = dispatchTeamJob(store, 'coding', job.id)
  assert.equal(dispatchTeamJob(store, 'coding', job.id).id, dispatch.id)
  registerProject(store, 'demo', { ...scope, testArgv: ['node', '--version'] })
  let ran = false
  const result = await workTeamOnce(store, { coding: async () => { ran = true; return { state: 'awaiting_owner' } }, document: async () => ({ state: 'blocked' }) })
  assert.equal(ran, false); assert.equal(result?.state, 'blocked')
  assert.equal(teamBrief(store).blocked.length, 1)
  assert.equal(await workTeamOnce(store), undefined)
  store.close()
})

test('dispatch claims serialize clients; expired claims block instead of replaying and reject late completion', () => {
  let time = Date.now(); const dir = mkdtempSync(join(tmpdir(), 'maxbot-team-race-'))
  const a = createStore(dir, () => time); const b = createStore(dir, () => time)
  const w = a.createWorkflow('Draft', 'Supplied facts', ['Use facts'])
  dispatchTeamJob(a, 'document', w.id)
  const first = a.claimDispatch()!
  assert.equal(b.claimDispatch(), undefined)
  time += 120001
  assert.equal(b.dispatches()[0].state, 'blocked')
  assert.equal(b.claimDispatch(), undefined)
  assert.throws(() => a.finishDispatch(first.id, first.claim!, 'completed'), /Stale/)
  assert.equal(dispatchTeamJob(a, 'document', w.id).state, 'blocked')
  a.close(); b.close()
})

test('completed worker dispatch still requires owner acceptance and evidence remains inspectable', async () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-team-complete-')))
  const w = store.createWorkflow('Draft', 'Facts', ['Mention facts']); dispatchTeamJob(store, 'document', w.id)
  await workTeamOnce(store, { coding: async () => ({ state: 'blocked' }), document: async id => {
    let claim = store.claimWorkflow(id, 'fixture', 'fixture', 'plan')
    store.completeWorkflowStage(id, claim.run.id, { content: 'Plan' })
    claim = store.claimWorkflow(id, 'fixture', 'fixture', 'draft')
    const draft = store.completeWorkflowStage(id, claim.run.id, { content: 'Facts' })
    claim = store.claimWorkflow(id, 'fixture', 'fixture', 'review')
    return store.completeWorkflowStage(id, claim.run.id, { artifactId: draft.draft!.id, verdict: 'pass', checks: [{ criterion: 0, passed: true, evidence: 'Draft says Facts' }] })
  } })
  const brief = teamBrief(store)
  assert.equal(brief.dispatches[0].state, 'completed')
  assert.equal(brief.needsOwner[0].state, 'awaiting_owner')
  assert.equal(store.tasks()[0].status, 'waiting')
  assert.equal(await workTeamOnce(store), undefined)
  store.close()
})

test('queue size is bounded and failures are visible without leaking connector errors', async () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-team-bound-')))
  for (let i = 0; i < 20; i++) dispatchTeamJob(store, 'document', store.createWorkflow(`Draft ${i}`, '', ['Finish']).id)
  assert.throws(() => dispatchTeamJob(store, 'document', store.createWorkflow('Overflow', '', ['Finish']).id), /limit/)
  const result = await workTeamOnce(store, { coding: async () => ({ state: 'blocked' }), document: async () => { throw new Error('private connector detail') } })
  assert.equal(result?.state, 'blocked'); assert.doesNotMatch(JSON.stringify(result), /private connector detail/)
  store.close()
})

import { artifactFor } from '../src/coding/artifact.ts'
import { critiqueCoding, type PeerFactory } from '../src/coordinator/critique.ts'

function finishFixtureCode(store: ReturnType<typeof createStore>, id: string, revision = 0, testsPass = true) {
  const job = store.codingJob(id)
  const { run } = store.claimCodingJob(id, { pho: { provider: 'fixture', model: 'fixture' } })
  const artifact = artifactFor(job.snapshot, [{ path: 'value.cjs', content: `module.exports = 2\n${revision ? '// clarified interface\n' : ''}` }])
  store.saveCodeArtifact(id, run.id, artifact)
  store.saveCodeTests(id, run.id, { artifactId: artifact.id, passed: testsPass, exitCode: testsPass ? 0 : 1, stopped: false, output: 'fixture evidence', runner: 'bubblewrap', argv: job.snapshot.testArgv })
  store.finishCodeReview(id, run.id, { artifactId: artifact.id, verdict: 'pass', checks: [{ criterion: 0, passed: true, evidence: 'Fixture assessment' }], security: { passed: true, evidence: 'Fixture assessment' } })
  return artifact
}
function peers(alwaysRevise = false): PeerFactory {
  return async role => ({ providerName: 'fixture', model: role, provider: { start(session) {
    const context = JSON.parse(session.input)
    if (role === 'ted') assert.equal(context.currentDiscussion.length, 5)
    const revise = role === 'designer' && (alwaysRevise || !context.previousDiscussion.length)
    let sent = false
    return { next: async () => {
      if (sent) return { status: 'complete', text: 'Review delivered', calls: [] }
      sent = true
      return { status: 'tools', text: '', calls: [{ id: 'review', name: 'submit_review', input: {
        artifactId: context.artifactId, verdict: revise ? 'revise' : 'pass', evidence: 'Concrete fixture evidence',
        proposal: revise ? 'Clarify the interface contract.' : 'Current candidate meets the supplied criterion.',
        respondsTo: context.previousDiscussion.length ? 'Addressed the prior designer objection.' : 'Initial assessment; considered available peer reports.',
      } }] }
    } }
  } } })
}

test('peer objections trigger one rework, preserve history, and gate exact owner acceptance', async () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-peer-loop-')))
  registerProject(store, 'demo', fixture())
  const job = createTeamCodingJob(store, 'demo', 'Fix', 'Return two', ['Return two'])
  dispatchTeamJob(store, 'coding', job.id); const dispatch = store.claimDispatch()!
  const first = finishFixtureCode(store, job.id)
  assert.throws(() => store.acceptCodingJob(job.id, first.id), /peer review/)
  assert.equal(teamBrief(store).needsOwner.length, 0)
  let rebuilds = 0
  const result = await critiqueCoding(store, dispatch, peers(), async () => { rebuilds++; finishFixtureCode(store, job.id, 1) })
  assert.equal(rebuilds, 1); assert.equal(result.teamGate?.state, 'approved')
  assert.equal(result.previous?.[0].artifact?.id, first.id)
  assert.notEqual(result.artifact?.id, first.id)
  assert.equal(store.dispatches()[0].discussion?.length, 12)
  assert.equal(teamBrief(store).needsOwner.length, 1)
  assert.throws(() => store.acceptCodingJob(job.id, first.id), /exact/)
  assert.equal(store.acceptCodingJob(job.id, result.artifact!.id).state, 'done')
  store.close()
})

test('Ted cannot waive a dissenting peer and debate ends after the revision budget', async () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-peer-cap-')))
  registerProject(store, 'demo', fixture())
  const job = createTeamCodingJob(store, 'demo', 'Fix', 'Return two', ['Return two'])
  dispatchTeamJob(store, 'coding', job.id); const dispatch = store.claimDispatch()!
  finishFixtureCode(store, job.id)
  let rebuilds = 0
  const result = await critiqueCoding(store, dispatch, peers(true), async () => { rebuilds++; finishFixtureCode(store, job.id, 1) })
  assert.equal(rebuilds, 1); assert.equal(result.state, 'blocked'); assert.equal(result.teamGate?.state, 'blocked')
  assert.throws(() => store.reviseTeamCodingJob(job.id, 'Again'), /unavailable/)
  assert.throws(() => store.acceptCodingJob(job.id, result.artifact!.id), /exact/)
  store.close()
})

test('peer approval cannot override failed execution evidence', () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'maxbot-peer-tests-')))
  registerProject(store, 'demo', fixture())
  const job = createTeamCodingJob(store, 'demo', 'Fix', 'Return two', ['Return two'])
  const artifact = finishFixtureCode(store, job.id, 0, false)
  assert.throws(() => store.setCodeTeamGate(job.id, artifact.id, true), /failed tests/)
  assert.throws(() => store.acceptCodingJob(job.id, artifact.id), /exact/)
  store.close()
})
