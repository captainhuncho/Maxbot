import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/core/store.ts'
import { recordedTurn } from '../src/core/run.ts'
import type { ModelProvider } from '../src/core/runtime.ts'

test('provider-independent task workflow persists evidence and distinguishes failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maxbot-run-'))
  const store = createStore(dir)
  const task = store.addTask({ title: 'Summarize board', owner: 'chief', status: 'todo', priority: 'normal' })
  const provider: ModelProvider = { start: () => ({ next: async () => ({ status: 'complete', text: 'One task checked', calls: [] }) }) }
  const options = { provider, store, channel: 'cli', providerName: 'test', model: 'test', system: 'Ted', input: 'Check', tools: [], effort: 'low' as const, execute: async () => '' }
  assert.equal(await recordedTurn({ ...options, taskId: task.id }), 'One task checked')
  assert.equal(store.tasks()[0].status, 'waiting')
  assert.equal(store.runs()[0].steps, 1)
  const broken: ModelProvider = { start: () => ({ next: async () => { throw new Error('private provider detail') } }) }
  await assert.rejects(recordedTurn({ ...options, provider: broken }), /private provider detail/)
  assert.equal(store.runs()[0].status, 'failed')
  assert.doesNotMatch(JSON.stringify(store.runs()), /private provider detail/)
  store.close()
  const reopened = createStore(dir)
  assert.equal(reopened.runs().find(r => r.taskId === task.id)?.output, 'One task checked')
  reopened.close()
})
