import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runTurn, type ModelProvider, type ModelTurn, type ToolResult } from '../src/core/runtime.ts'

const tool = { name: 'save', description: 'Save a task', parameters: {
  type: 'object' as const, properties: { title: { type: 'string' } }, required: ['title'],
} }
function scripted(turns: ModelTurn[], received: ToolResult[][] = []): ModelProvider {
  return { start: () => ({ next: async results => {
    if (results) received.push(results)
    const turn = turns.shift()
    assert.ok(turn)
    return turn
  } }) }
}
const done: ModelTurn = { text: 'Finished', calls: [], status: 'complete' }

test('host validates tools and arguments, and runs dependent operations in order', async () => {
  const executed: string[] = []
  const received: ToolResult[][] = []
  const provider = scripted([{ text: '', status: 'tools', calls: [
    { id: '1', name: 'send_email', input: {} },
    { id: '2', name: 'save', input: { title: 4 } },
    { id: '3', name: 'save', input: { title: 'first', approval: true } },
    { id: '4', name: 'save', input: { title: 'first' } },
    { id: '5', name: 'save', input: { title: 'second' } },
  ] }, done], received)
  const output = await runTurn({ provider, system: '', input: '', effort: 'low', tools: [tool],
    execute: async (_name, input) => { await Promise.resolve(); executed.push(String(input.title)); return executed.join(',') },
  })
  assert.equal(output.output, 'Finished')
  assert.deepEqual(executed, ['first', 'second'])
  assert.deepEqual(received[0].map(r => !!r.error), [true, true, true, false, false])
  assert.equal(received[0][4].content, 'first,second')
})

test('duplicate call IDs cannot repeat side effects', async () => {
  let writes = 0
  const call = { id: 'same', name: 'save', input: { title: 'x' } }
  const provider = scripted([{ text: '', status: 'tools', calls: [call] }, { text: '', status: 'tools', calls: [call] }])
  await assert.rejects(runTurn({ provider, system: '', input: '', effort: 'low', tools: [tool],
    execute: async () => { writes++; return 'saved' },
  }), /duplicate/)
  assert.equal(writes, 1)
})

test('incomplete or refused model output never executes embedded calls', async () => {
  for (const status of ['incomplete', 'refused'] as const) {
    await runTurn({ provider: scripted([{ status, text: '', calls: [{ id: '1', name: 'save', input: { title: 'x' } }] }]),
      system: '', input: '', effort: 'low', tools: [tool], execute: async () => assert.fail('must not execute'),
    })
  }
})

test('tool errors are redacted and the loop is bounded', async () => {
  const received: ToolResult[][] = []
  const output = await runTurn({ provider: scripted([
    { status: 'tools', text: '', calls: [{ id: '1', name: 'save', input: { title: 'x' } }] },
    { status: 'continue', text: '', calls: [] },
  ], received), system: '', input: '', effort: 'low', tools: [tool], maxSteps: 2,
  execute: async () => { throw new Error('private connector detail') },
  })
  assert.match(output.output, /step limit/)
  assert.equal(received[0][0].error, true)
  assert.doesNotMatch(received[0][0].content, /private connector detail/)
})
