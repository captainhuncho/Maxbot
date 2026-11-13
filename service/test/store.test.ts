import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The store reads DATA_DIR when it loads, so point it at a fresh folder first.
const dir = mkdtempSync(join(tmpdir(), 'cos-store-'))
process.env.DATA_DIR = dir
const { store } = await import('../src/store.ts')

test('tasks are saved to disk', () => {
  const task = { id: '1', title: 'Reply to investor', owner: 'Maxwell', status: 'todo', priority: 'high', updatedAt: '2026-11-13T00:00:00Z' } as const
  store.setTasks([task])
  assert.deepEqual(store.tasks(), [task])
  const saved = JSON.parse(readFileSync(join(dir, 'cos.json'), 'utf8'))
  assert.deepEqual(saved.tasks, [task])
})

test('the log keeps only the latest 200 entries, each stamped with a time', () => {
  for (let i = 0; i < 205; i++) store.addLog({ who: 'cos', channel: 'sms', text: `msg ${i}` })
  const log = store.log()
  assert.equal(log.length, 200)
  assert.equal(log[0]?.text, 'msg 5')
  assert.equal(log.at(-1)?.text, 'msg 204')
  assert.ok(!Number.isNaN(Date.parse(log[0]?.at ?? '')))
})
