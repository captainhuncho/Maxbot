import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AddressInfo } from 'node:net'
import { request } from 'node:http'
import { createStore } from '../src/core/store.ts'
import { createDashboard } from '../src/dashboard/server.ts'

function complete(store: ReturnType<typeof createStore>, id: string) {
  let c = store.claimWorkflow(id, 'fixture', 'fixture', 'plan')
  store.completeWorkflowStage(id, c.run.id, { content: 'Plan from supplied facts.' })
  c = store.claimWorkflow(id, 'fixture', 'fixture', 'draft')
  const w = store.completeWorkflowStage(id, c.run.id, { content: 'A real persisted fixture deliverable.' })
  c = store.claimWorkflow(id, 'fixture', 'fixture', 'review')
  return store.completeWorkflowStage(id, c.run.id, { artifactId: w.draft!.id, verdict: 'pass', checks: [{ criterion: 0, passed: true, evidence: 'Draft contains the supplied facts.' }] })
}

test('dashboard persists one goal, rejects cross-site/invalid requests, runs it and serves exact evidence', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-dashboard-'))
  const store = createStore(dir)
  const dashboard = createDashboard(store, { assets: resolve('dashboard'), autoStart: false,
    executors: { document: async id => complete(store, id), coding: async () => ({ state: 'blocked' }) } })
  const server = dashboard.app.listen(0, '127.0.0.1')
  await new Promise<void>(r => server.once('listening', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const body = { title: 'Useful goal', goal: 'Write from these supplied facts.', criteria: ['Use supplied facts'], submissionId: '12345678-1234-1234-1234-123456789abc' }
  const { csrfToken } = await (await fetch(base + '/api/session')).json()
  const headers = { 'Content-Type': 'application/json', 'X-Maxbot-CSRF': csrfToken }
  const submit = (value: unknown, extra = {}) => fetch(base + '/api/goals', { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(value) })
  try {
    assert.equal((await submit(body, { Origin: 'https://evil.example' })).status, 403)
    assert.equal((await submit(body, { 'X-Maxbot-CSRF': 'wrong' })).status, 403)
    const badHostStatus = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(base + '/api/state', { headers: { Host: 'evil.example' } }, response => { response.resume(); resolve(response.statusCode) })
      req.on('error', reject); req.end()
    })
    assert.equal(badHostStatus, 403)
    assert.equal((await submit({ ...body, projectId: 'unregistered' })).status, 400)
    assert.equal((await submit({ ...body, goal: '' })).status, 400)
    assert.equal(store.tasks().length, 0)
    const response = await submit(body)
    assert.equal(response.status, 202)
    const first = await response.json()
    assert.deepEqual(await (await submit(body)).json(), first)
    assert.equal(store.tasks().length, 1)
    assert.equal(store.dispatches().length, 1)
    assert.equal((await submit({ ...body, goal: 'Changed request' })).status, 409)
    assert.equal(store.tasks().length, 1)
    assert.equal((await fetch(base + '/api/worker', { method: 'POST', headers })).status, 200)
    await dashboard.tick()
    const state = await (await fetch(base + '/api/state')).json()
    assert.equal(state.tasks[0].state, 'awaiting_owner')
    const { detail } = await (await fetch(base + '/api/task?source=main&id=' + first.taskId)).json()
    assert.equal(detail.draft.content, 'A real persisted fixture deliverable.')
    assert.equal(detail.review.artifactId, detail.draft.id)
    assert.equal(detail.runs.length, 3)
    assert.ok(detail.runs.every((r: { status: string }) => r.status === 'completed'))
    assert.equal(detail.accepted, undefined)
    assert.equal((await fetch(base + '/api/task?source=trial&id=999')).status, 404)
    assert.equal((await fetch(base + '/api/accept', { method: 'POST', headers })).status, 404)
    // Receipt survives a second connection and cannot silently change kind/content.
    const reopened = createStore(dir)
    const workflow = reopened.workflow(detail.id)
    assert.equal(workflow.state, 'awaiting_owner')
    assert.equal(reopened.tasks().length, 1)
    reopened.close()
  } finally {
    await dashboard.close(); server.closeAllConnections(); await new Promise<void>(r => server.close(() => r()))
    store.close(); rmSync(dir, { recursive: true, force: true })
  }
})

test('atomic submission receipt survives restart and conflicts across job kinds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-dashboard-receipt-'))
  let store = createStore(dir)
  const submission = { key: 'one', fingerprint: 'same' }
  const first = store.createWorkflow('Title', 'Facts', ['Result'], submission)
  store.close(); store = createStore(dir)
  try {
    assert.equal(store.createWorkflow('Title', 'Facts', ['Result'], submission).id, first.id)
    assert.throws(() => store.createWorkflow('Title', 'Facts', ['Result'], { ...submission, fingerprint: 'changed' }), /already used/)
    assert.throws(() => store.createCodingJob({ title: 'Code', request: 'Result', criteria: ['Result'], repo: '/fixture', base: 'fixture', files: [], editable: [], sources: {}, modes: {}, testArgv: ['node'] }, 'project', submission), /already used/)
    assert.equal(store.tasks().length, 1)
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('shutdown drains the active worker even after a second tick', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-dashboard-drain-'))
  const store = createStore(dir)
  const w = store.createWorkflow('Title', 'Facts', ['Result'])
  store.enqueueDispatch('document', w.id)
  let release!: () => void
  const blocked = new Promise<void>(r => { release = r })
  const dashboard = createDashboard(store, { assets: '.', intervalMs: 60000,
    executors: { document: async () => { await blocked; return { state: 'blocked' } }, coding: async () => ({ state: 'blocked' }) } })
  void dashboard.tick(); void dashboard.tick()
  let closed = false
  const closing = dashboard.close().then(() => { closed = true })
  await new Promise(r => setImmediate(r)); assert.equal(closed, false)
  release(); await closing
  assert.equal(closed, true)
  store.close(); rmSync(dir, { recursive: true, force: true })
})
