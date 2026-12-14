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

test('Ted can queue a workflow but cannot accept it through a model tool', async () => {
  let turn = 0
  const provider: ModelProvider = { start: () => ({ next: async results => {
    if (++turn === 1) return { status: 'tools', text: '', calls: [{ id: 'queue', name: 'workflow_create', input: { title: 'Draft update', context: 'Beta only', criteria: ['Mention beta'] } }] }
    if (turn === 2) {
      const workflow = JSON.parse(results![0].content)
      return { status: 'tools', text: '', calls: [{ id: 'accept', name: 'workflow_accept', input: { id: workflow.id } }] }
    }
    assert.equal(results?.[0].error, true)
    return { status: 'complete', text: 'Queued for the worker CLI', calls: [] }
  } }) }
  await think('Draft an update', 'cli', provider)
  const task = store.tasks().find(t => t.title === 'Draft update')!
  assert.equal(task.status, 'todo')
  assert.equal(store.workflow(task.workflowId!).state, 'plan')
})

test('Ted dispatches document work idempotently and reports evidence without acceptance tools', async () => {
  let turn = 0; let id = ''; let dispatchId = ''
  const provider: ModelProvider = { start: options => {
    assert.ok(options.tools.some(t => t.name === 'team_dispatch'))
    assert.ok(!options.tools.some(t => /accept|register|shell|publish/.test(t.name)))
    return { next: async results => {
      if (++turn === 1) return { status: 'tools', text: '', calls: [{ id: 'create', name: 'workflow_create', input: { title: 'Coordinated draft', context: 'Facts', criteria: ['Use facts'] } }] }
      if (turn === 2) {
        id = JSON.parse(results![0].content).id
        return { status: 'tools', text: '', calls: [{ id: 'dispatch', name: 'team_dispatch', input: { kind: 'document', id } }] }
      }
      if (turn === 3) {
        dispatchId = JSON.parse(results![0].content).id
        return { status: 'tools', text: '', calls: [{ id: 'duplicate', name: 'team_dispatch', input: { kind: 'document', id } }] }
      }
      if (turn === 4) {
        assert.equal(JSON.parse(results![0].content).id, dispatchId)
        return { status: 'tools', text: '', calls: [{ id: 'brief', name: 'team_brief', input: {} }] }
      }
      const brief = JSON.parse(results![0].content)
      assert.equal(brief.dispatches.find((d: { id: string }) => d.id === dispatchId).state, 'queued')
      return { status: 'complete', text: 'Queued for the team worker; execution has not started.', calls: [] }
    } }
  } }
  assert.match(await think('Draft from the facts and dispatch it', 'cli', provider), /execution has not started/)
  assert.equal(store.workflow(id).state, 'plan')
})
