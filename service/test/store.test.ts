import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/core/store.ts'

const directory = () => mkdtempSync(join(tmpdir(), 'maxbot-store-'))
const task = { title: 'Reply to investor', owner: 'chief', status: 'todo', priority: 'high' } as const
const runInput = { channel: 'cli', provider: 'test', model: 'test' }

test('two clients share committed state and preserve independent updates', () => {
  const dir = directory()
  const first = createStore(dir)
  const second = createStore(dir)
  try {
    const a = first.addTask(task)
    const b = second.addTask({ ...task, title: 'Check board' })
    assert.notEqual(a.id, b.id)
    first.updateTask(a.id, { note: 'draft ready' })
    second.updateTask(a.id, { status: 'waiting' })
    assert.equal(first.tasks()[0].note, 'draft ready')
    assert.equal(first.tasks()[0].status, 'waiting')
    assert.equal(second.tasks().length, 2)
  } finally { first.close(); second.close() }
  const reopened = createStore(dir)
  assert.equal(reopened.tasks().length, 2)
  reopened.close()
})

test('legacy import is one-time and preserves cos.json unchanged', () => {
  const dir = directory()
  const original = JSON.stringify({ tasks: [{ ...task, id: '7', updatedAt: '2026-01-01' }], log: [] })
  writeFileSync(join(dir, 'cos.json'), original)
  const first = createStore(dir)
  assert.equal(first.tasks()[0].id, '7')
  first.updateTask('7', { note: 'new' })
  first.close()
  const second = createStore(dir)
  assert.equal(second.tasks()[0].note, 'new')
  assert.equal(readFileSync(join(dir, 'cos.json'), 'utf8'), original)
  second.close()
})

test('corrupt legacy data fails closed rather than silently starting an empty board', () => {
  const dir = directory()
  writeFileSync(join(dir, 'cos.json'), '{broken')
  assert.throws(() => createStore(dir), /Cannot import/)
  writeFileSync(join(dir, 'cos.json'), 'null')
  assert.throws(() => createStore(dir), /Invalid legacy/)
  writeFileSync(join(dir, 'cos.json'), JSON.stringify({ tasks: [], log: [] }))
  const recovered = createStore(dir)
  assert.deepEqual(recovered.tasks(), [])
  recovered.close()
})

test('active tasks cannot be claimed twice; expired runs become interrupted after restart', () => {
  let time = Date.now()
  const dir = directory()
  const first = createStore(dir, () => time)
  const work = first.addTask(task)
  const run = first.startRun({ ...runInput, taskId: work.id })
  assert.throws(() => first.startRun({ ...runInput, taskId: work.id }), /active run/)
  first.checkpoint(run.id, 2)
  first.close()
  time += 120_001
  const second = createStore(dir, () => time)
  assert.equal(second.runs()[0].status, 'interrupted')
  assert.equal(second.tasks()[0].status, 'waiting')
  assert.throws(() => second.checkpoint(run.id, 3), /no longer active/)
  assert.throws(() => second.finishRun(run.id, 'completed'), /no longer active/)
  second.close()
})

test('completed run leaves deliverable waiting for owner review and preserves output', () => {
  const store = createStore(directory())
  const work = store.addTask(task)
  const run = store.startRun({ ...runInput, taskId: work.id })
  store.finishRun(run.id, 'completed', 'Draft ready')
  assert.equal(store.runs()[0].output, 'Draft ready')
  assert.equal(store.tasks()[0].status, 'waiting')
  store.close()
})

test('conversation retains the last 200 entries', () => {
  const store = createStore(directory())
  for (let i = 0; i < 205; i++) store.addLog({ who: 'cos', channel: 'cli', text: `msg ${i}` })
  assert.equal(store.log().length, 200)
  assert.equal(store.log()[0].text, 'msg 5')
  assert.ok(!Number.isNaN(Date.parse(store.log()[0].at)))
  store.close()
})
