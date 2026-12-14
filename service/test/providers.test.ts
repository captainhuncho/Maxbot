import { test } from 'node:test'
import assert from 'node:assert/strict'
import OpenAI from 'openai'
import Anthropic from '@anthropic-ai/sdk'
import { openaiProvider } from '../src/providers/openai.ts'
import { anthropicProvider } from '../src/providers/anthropic.ts'
import { configuredProvider } from '../src/providers/index.ts'
import { runTurn } from '../src/core/runtime.ts'

const tools = [{ name: 'lookup', description: 'Read board', parameters: { type: 'object' as const, properties: {} } }]

test('OpenAI completes a tool round trip with no Anthropic credential or stored response', async () => {
  const requests: Record<string, unknown>[] = []
  const client = new OpenAI({ apiKey: 'test-only', maxRetries: 0, fetch: async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)))
    return Response.json({ id: 'resp_test', object: 'response', status: 'completed', output: requests.length === 1 ? [
      { type: 'reasoning', id: 'r1', summary: [], encrypted_content: 'opaque-test' },
      { type: 'function_call', id: 'fc1', call_id: 'call1', name: 'lookup', arguments: '{}' },
    ] : [{ type: 'message', id: 'm1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'Board checked', annotations: [] }] }] })
  } })
  const result = await runTurn({ provider: openaiProvider('test-model', client), system: 'Ted', input: 'Check board', tools, effort: 'low', execute: async () => 'one task' })
  assert.equal(result.output, 'Board checked')
  assert.equal(requests[0].store, false)
  const next = requests[1].input as Record<string, unknown>[]
  assert.ok(next.some(x => x.type === 'reasoning' && x.encrypted_content === 'opaque-test'))
  assert.ok(next.some(x => x.type === 'function_call_output' && x.call_id === 'call1' && x.output === 'one task'))
})

test('Anthropic retains its tool result protocol behind the same core', async () => {
  const requests: Record<string, unknown>[] = []
  const client = new Anthropic({ apiKey: 'test-only', maxRetries: 0, fetch: async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)))
    return Response.json({ id: 'msg_test', type: 'message', role: 'assistant', model: 'test-model',
      stop_reason: requests.length === 1 ? 'tool_use' : 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
      content: requests.length === 1 ? [{ type: 'tool_use', id: 'call1', name: 'lookup', input: {} }] : [{ type: 'text', text: 'Board checked' }],
    })
  } })
  const result = await runTurn({ provider: anthropicProvider('test-model', client), system: 'Ted', input: 'Check board', tools, effort: 'low', execute: async () => 'one task' })
  assert.equal(result.output, 'Board checked')
  const messages = requests[1].messages as { content: { type: string; tool_use_id?: string }[] }[]
  assert.equal(messages.at(-1)?.content[0].tool_use_id, 'call1')
})

test('configuration explicitly selects a provider, with no silent fallback', async () => {
  await assert.rejects(configuredProvider({ COS_PROVIDER: 'unknown' }), /Unsupported/)
  await assert.rejects(configuredProvider({ COS_ALLOW_API_BILLING: '1', COS_PROVIDER: 'openai', OPENAI_API_KEY: 'test-only' }), /COS_MODEL/)
  const provider = await configuredProvider({ COS_ALLOW_API_BILLING: '1', COS_PROVIDER: 'openai', COS_MODEL: 'test-model', OPENAI_API_KEY: 'test-only' })
  assert.equal(typeof provider.start, 'function')
})
