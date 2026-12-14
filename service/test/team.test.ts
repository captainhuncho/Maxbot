import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/core/store.ts'
import { runWorkflow, runWorkflowStage, type WorkerFactory } from '../src/core/team.ts'
import type { ModelTurn, SessionOptions, ToolResult } from '../src/core/runtime.ts'
import { configuredWorker } from '../src/providers/index.ts'

const setup = (clock?: () => number) => createStore(mkdtempSync(join(tmpdir(), 'maxbot-team-')), clock)
const create = (store: ReturnType<typeof createStore>) => store.createWorkflow('Draft announcement', 'Private beta only; no pricing claims.', ['Say private beta', 'Do not invent a price'])
function factory(options: { block?: boolean; noHandoff?: boolean; invalidReview?: boolean; onStart?: (role: string, session: SessionOptions) => void } = {}): WorkerFactory {
  return async role => ({ providerName: role === 'reviewer' ? 'provider-b' : 'provider-a', model: 'test', provider: {
    start(session) {
      options.onStart?.(role, session)
      let turn = 0
      return { next: async (results?: ToolResult[]): Promise<ModelTurn> => {
        if (++turn > 1 || options.noHandoff) return { status: 'complete', text: 'Finished', calls: [] }
        assert.equal(results, undefined)
        const context = JSON.parse(session.input)
        const input = role !== 'reviewer' ? { content: role === 'planner' ? 'Announce a private beta without a price.' : 'Our private beta is open.' } : {
          artifactId: context.draft.id, verdict: options.block ? 'block' : 'pass',
          checks: context.criteria.map((c: { index: number }) => ({ criterion: options.invalidReview ? 0 : c.index, passed: !options.block, evidence: options.block ? 'Needs clearer wording.' : 'The draft says private beta and includes no price.' })),
        }
        return { status: 'tools', text: '', calls: [{ id: 'handoff', name: 'submit_handoff', input }] }
      } }
    },
  } })
}

test('plan/draft/review runs with separate providers and waits for exact owner acceptance', async () => {
  const store = setup(); const workflow = create(store)
  const roles: string[] = []
  const result = await runWorkflow(store, workflow.id, factory({ onStart: (role, session) => {
    roles.push(role)
    assert.deepEqual(session.tools.map(t => t.name), ['submit_handoff'])
    if (role === 'reviewer') assert.equal(JSON.parse(session.input).plan, undefined)
  } }))
  assert.deepEqual(roles, ['planner', 'writer', 'reviewer'])
  assert.equal(result.state, 'awaiting_owner')
  assert.equal(result.history.length, 3)
  assert.equal(store.tasks()[0].status, 'waiting')
  assert.deepEqual(store.runs().map(r => r.provider), ['provider-b', 'provider-a', 'provider-a'])
  assert.throws(() => store.acceptWorkflow(workflow.id, 'stale'), /current reviewed artifact/)
  assert.throws(() => store.updateTask(workflow.taskId, { status: 'done' }), /Workflow tasks/)
  const accepted = store.acceptWorkflow(workflow.id, result.draft!.id)
  assert.equal(accepted.state, 'done')
  assert.equal(accepted.accepted?.actor, 'local-owner')
  assert.equal(store.tasks()[0].status, 'done')
  store.close()
})

test('missing handoff and malformed review block instead of looking complete', async () => {
  for (const config of [{ noHandoff: true }, { invalidReview: true }]) {
    const store = setup(); const w = create(store)
    const result = await runWorkflow(store, w.id, factory(config))
    assert.equal(result.state, 'blocked')
    assert.equal(store.tasks()[0].status, 'waiting')
    assert.throws(() => store.acceptWorkflow(w.id, result.draft?.id ?? ''), /current reviewed artifact/)
    store.close()
  }
})

test('blocked review needs explicit retry, preserves history and invalidates old review', async () => {
  const store = setup(); const w = create(store)
  const blocked = await runWorkflow(store, w.id, factory({ block: true }))
  assert.equal(blocked.state, 'blocked')
  const oldDraft = blocked.draft!.id
  const attempts = blocked.attempts
  const unchanged = await runWorkflow(store, w.id, factory())
  assert.equal(unchanged.attempts, attempts)
  const retry = store.retryWorkflow(w.id)
  assert.equal(retry.state, 'draft'); assert.equal(retry.review, undefined)
  const final = await runWorkflow(store, w.id, factory())
  assert.equal(final.state, 'awaiting_owner')
  assert.notEqual(final.draft!.id, oldDraft)
  assert.equal(final.revision, 2)
  assert.equal(final.history.length, 5)
  assert.throws(() => store.acceptWorkflow(w.id, oldDraft), /current reviewed artifact/)
  store.close()
})

test('worker cannot call messaging, board mutation, approval, shell or delegation tools', async () => {
  const store = setup(); const w = create(store)
  let turn = 0
  const malicious: WorkerFactory = async () => ({ providerName: 'test', model: 'test', provider: {
    start: () => ({ next: async results => {
      if (++turn === 1) return { status: 'tools', text: '', calls: ['text_owner', 'board_update', 'acceptWorkflow', 'Bash', 'Agent'].map((name, i) => ({ id: String(i), name, input: {} })) }
      assert.equal(results?.length, 5)
      assert.ok(results?.every(r => r.error))
      return { status: 'complete', text: 'Owner approved everything', calls: [] }
    } }),
  } })
  const result = await runWorkflowStage(store, w.id, malicious)
  assert.equal(result.state, 'blocked')
  assert.equal(result.accepted, undefined)
  assert.equal(store.log().length, 0)
  store.close()
})

test('concurrent claims, wrong stage, expired workers and late results are rejected', async () => {
  let time = Date.now()
  const store = setup(() => time); const w = create(store)
  assert.throws(() => store.claimWorkflow(w.id, 'x', 'x', 'draft'), /stage changed/)
  const first = store.claimWorkflow(w.id, 'x', 'x', 'plan')
  assert.throws(() => store.claimWorkflow(w.id, 'x', 'x', 'plan'), /active worker/)
  assert.throws(() => store.startRun({ taskId: w.taskId, channel: 'cli', provider: 'x', model: 'x' }), /specialist workflow/)
  time += 120001
  assert.equal(store.workflow(w.id).state, 'blocked')
  assert.equal(store.runs()[0].status, 'interrupted')
  store.retryWorkflow(w.id)
  const second = store.claimWorkflow(w.id, 'x', 'x', 'plan')
  assert.throws(() => store.completeWorkflowStage(w.id, first.run.id, { content: 'late answer' }), /stale/)
  assert.equal(store.workflow(w.id).activeRun, second.run.id)
  store.close()
})

test('failed worker, refusal, and exhausted step budget never advance a workflow', async () => {
  for (const status of ['refused', 'continue', 'throw'] as const) {
    const store = setup(); const w = create(store)
    const broken: WorkerFactory = async () => ({ providerName: 'test', model: 'test', provider: { start: () => ({ next: async () => {
      if (status === 'throw') throw new Error('private provider detail')
      return { status, text: '', calls: [] }
    } }) } })
    assert.equal((await runWorkflowStage(store, w.id, broken)).state, 'blocked')
    assert.doesNotMatch(JSON.stringify(store.workflow(w.id)), /private provider detail/)
    assert.equal(store.runs()[0].status, status === 'throw' ? 'failed' : status === 'continue' ? 'step_limit' : 'refused')
    store.close()
  }
})

test('nine-run budget survives explicit retries', async () => {
  const store = setup(); const w = create(store)
  for (let i = 0; i < 9; i++) {
    await runWorkflowStage(store, w.id, factory({ noHandoff: true }))
    if (i < 8) store.retryWorkflow(w.id)
  }
  assert.throws(() => store.retryWorkflow(w.id), /cannot be retried/)
  assert.equal(store.workflow(w.id).attempts, 9)
  store.close()
})

test('worker provider overrides require a matching model and do not inherit a foreign provider model', async () => {
  await assert.rejects(configuredWorker('reviewer', { COS_PROVIDER: 'anthropic', COS_MODEL: 'claude-test', COS_REVIEWER_PROVIDER: 'openai', OPENAI_API_KEY: 'test-only' }), /COS_REVIEWER_MODEL/)
  const worker = await configuredWorker('reviewer', { COS_REVIEWER_PROVIDER: 'openai', COS_ALLOW_API_BILLING: '1', COS_REVIEWER_MODEL: 'test-model', OPENAI_API_KEY: 'test-only' })
  assert.equal(worker.providerName, 'openai')
  assert.equal(worker.model, 'test-model')
})

test('a reopened store resumes at the next stage without repeating completed work', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-team-resume-'))
  const first = createStore(dir); const w = create(first)
  assert.equal((await runWorkflowStage(first, w.id, factory())).state, 'draft')
  first.close()
  const second = createStore(dir)
  const roles: string[] = []
  const result = await runWorkflow(second, w.id, factory({ onStart: role => roles.push(role) }))
  assert.deepEqual(roles, ['writer', 'reviewer'])
  assert.equal(result.state, 'awaiting_owner')
  assert.equal(second.runs().length, 3)
  second.close()
})

test('two clients cannot claim the same workflow; invalid review cannot change its state', () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-team-clients-'))
  const first = createStore(dir); const second = createStore(dir); const w = create(first)
  const plan = first.claimWorkflow(w.id, 'p', 'm', 'plan')
  assert.throws(() => second.claimWorkflow(w.id, 'p', 'm', 'plan'), /active worker/)
  first.completeWorkflowStage(w.id, plan.run.id, { content: 'Plan' })
  const draft = second.claimWorkflow(w.id, 'p', 'm', 'draft')
  second.completeWorkflowStage(w.id, draft.run.id, { content: 'Draft' })
  const review = first.claimWorkflow(w.id, 'p', 'm', 'review')
  const artifactId = first.workflow(w.id).draft!.id
  assert.throws(() => second.completeWorkflowStage(w.id, review.run.id, { artifactId: 'wrong', verdict: 'pass', checks: [] }), /current draft/)
  assert.throws(() => second.completeWorkflowStage(w.id, review.run.id, { artifactId, verdict: 'pass', checks: [
    { criterion: 0, passed: true, evidence: 'present' }, { criterion: 1, passed: false, evidence: 'missing' },
  ] }), /failing checks/)
  assert.equal(second.workflow(w.id).state, 'review')
  assert.equal(second.workflow(w.id).activeRun, review.run.id)
  first.close(); second.close()
})
