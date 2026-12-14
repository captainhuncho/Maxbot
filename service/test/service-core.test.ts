import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import type { ModelProvider } from '../src/core/runtime.ts'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'maxbot-service-'))
const { think } = await import('../src/agent.ts')
const { store } = await import('../src/store.ts')

test('standalone CLI shares tasks with the running service without model or phone credentials', () => {
  const env = { ...process.env }
  for (const key of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN']) delete env[key]
  execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'task-add', 'Check project'], { cwd: process.cwd(), env })
  assert.equal(store.tasks()[0].title, 'Check project')
  const tasks = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'tasks'], { cwd: process.cwd(), env, encoding: 'utf8' }))
  assert.equal(tasks[0].id, store.tasks()[0].id)
})

test('Ted executes board tools through the neutral core and persists the result', async () => {
  let turn = 0
  const provider: ModelProvider = { start: () => ({ next: async results => {
    if (++turn === 1) return { status: 'tools', text: '', calls: [{ id: 'call1', name: 'board_add', input: { title: 'Review result', owner: 'chief' } }] }
    assert.match(results?.[0].content ?? '', /Added/)
    return { status: 'complete', text: 'Task added', calls: [] }
  } }) }
  assert.equal(await think('Add a task', 'cli', provider), 'Task added')
  assert.ok(store.tasks().some(t => t.title === 'Review result'))
  assert.equal(store.runs()[0].status, 'completed')
  assert.equal(store.runs()[0].output, 'Task added')
})
