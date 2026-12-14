import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/core/store.ts'
import { startTeamWorker } from '../src/coordinator/worker.ts'
import { deliverNotifications } from '../src/coordinator/notifications.ts'

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
function complete(store: ReturnType<typeof createStore>, id: string) {
  let c = store.claimWorkflow(id, 'fixture', 'fixture', 'plan')
  store.completeWorkflowStage(id, c.run.id, { content: 'Plan' })
  c = store.claimWorkflow(id, 'fixture', 'fixture', 'draft')
  const w = store.completeWorkflowStage(id, c.run.id, { content: 'Facts' })
  c = store.claimWorkflow(id, 'fixture', 'fixture', 'review')
  return store.completeWorkflowStage(id, c.run.id, { artifactId: w.draft!.id, verdict: 'pass', checks: [{ criterion: 0, passed: true, evidence: 'Facts' }] })
}

test('automatic worker picks up later work, serializes ticks, notifies once, and stops at budget', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-worker-')); const store = createStore(dir)
  let runs = 0; const messages: string[] = []
  const sink = { destination: 'fixture', send: async (text: string) => { messages.push(text) } }
  const worker = startTeamWorker(store, 1, { intervalMs: 5, sink, executors: {
    coding: async () => { throw Error('Unexpected') }, document: async id => { runs++; await delay(30); return complete(store, id) },
  } })
  try {
    await delay(10)
    const w = store.createWorkflow('Draft', 'Facts', ['Facts']); store.enqueueDispatch('document', w.id)
    const extra = store.createWorkflow('Second', 'Facts', ['Facts']); store.enqueueDispatch('document', extra.id)
    await worker.done
    assert.equal(runs, 1); assert.equal(messages.length, 1)
    assert.match(messages[0], new RegExp(store.workflow(w.id).draft!.id))
    assert.match(messages[0], /owner acceptance is still pending/)
    assert.equal(store.notifications()[0].delivery.state, 'sent')
    assert.equal(store.dispatches()[1].state, 'queued')
    const other = createStore(dir)
    await deliverNotifications(other, sink); other.close()
    assert.equal(messages.length, 1)
  } finally { await worker.stop(); store.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('shutdown drains active work and preserves unsent notification for restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-drain-')); const store = createStore(dir)
  let started!: () => void; const running = new Promise<void>(resolve => { started = resolve })
  let release!: () => void; const hold = new Promise<void>(resolve => { release = resolve })
  const w = store.createWorkflow('Draft', 'Facts', ['Facts']); store.enqueueDispatch('document', w.id)
  const worker = startTeamWorker(store, 1, { intervalMs: 5, executors: {
    coding: async () => ({ state: 'blocked' }), document: async id => { started(); await hold; return complete(store, id) },
  } })
  await running
  let stopped = false; const draining = worker.stop().then(() => { stopped = true })
  await delay(10); assert.equal(stopped, false)
  release(); await draining
  assert.equal(store.notifications().length, 1); store.close()
  const restarted = createStore(dir); let sends = 0
  await deliverNotifications(restarted, { destination: 'fixture', send: async () => { sends++ } })
  assert.equal(sends, 1); assert.equal(restarted.notifications()[0].delivery.state, 'sent')
  restarted.close(); rmSync(dir, { recursive: true, force: true })
})

test('failures and expired claims notify once; ambiguous delivery is not retried across clients', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-notify-')); let time = Date.now()
  const a = createStore(dir, () => time); const b = createStore(dir, () => time)
  const w = a.createWorkflow('Draft', 'Facts', ['Facts']); a.enqueueDispatch('document', w.id); a.claimDispatch()
  time += 120001
  assert.equal(b.notifications()[0].dispatchState, 'blocked')
  assert.equal(a.notifications().length, 1)
  let sends = 0
  const sink = { destination: 'fixture', send: async () => { sends++; throw Error('private transport error') } }
  await Promise.all([deliverNotifications(a, sink), deliverNotifications(b, sink)])
  await deliverNotifications(a, sink)
  assert.equal(sends, 1); assert.equal(a.notifications()[0].delivery.state, 'uncertain')
  assert.doesNotMatch(JSON.stringify(a.notifications()), /private transport/)
  a.close(); b.close(); rmSync(dir, { recursive: true, force: true })
})

test('worker exception creates a blocked notification without exposing the exception', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-worker-error-')); const store = createStore(dir)
  const w = store.createWorkflow('Draft', 'Facts', ['Facts']); store.enqueueDispatch('document', w.id)
  const messages: string[] = []
  const worker = startTeamWorker(store, 1, { sink: { destination: 'fixture', send: async text => { messages.push(text) } }, executors: {
    coding: async () => ({ state: 'blocked' }), document: async () => { throw new Error('secret connector detail') },
  } })
  await worker.done
  assert.equal(messages.length, 1); assert.match(messages[0], /blocked/)
  assert.doesNotMatch(messages[0], /secret connector detail/)
  assert.equal(store.notifications()[0].delivery.state, 'sent')
  store.close(); rmSync(dir, { recursive: true, force: true })
})

test('restart after a persisted sending claim never automatically repeats an uncertain send', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-notify-crash-')); const store = createStore(dir)
  const w = store.createWorkflow('Draft', 'Facts', ['Facts']); store.enqueueDispatch('document', w.id)
  const d = store.claimDispatch()!; store.finishDispatch(d.id, d.claim!, 'blocked', 'Interrupted')
  store.claimNotification('fixture'); store.close()
  const restarted = createStore(dir); let sends = 0
  await deliverNotifications(restarted, { destination: 'fixture', send: async () => { sends++ } })
  assert.equal(sends, 0); assert.equal(restarted.notifications()[0].delivery.state, 'sending')
  restarted.close(); rmSync(dir, { recursive: true, force: true })
})
