import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

// The default model each specialist is registered with. Ted can pass another on the Agent call for one task.
const EXPECTED: Record<string, string> = {
  pho: 'opus',
  popo: 'opus',
  designer: 'sonnet',
  tester: 'sonnet',
  ama: 'sonnet',
  finance: 'sonnet',
  marketing: 'sonnet',
  support: 'sonnet',
  sales: 'sonnet',
  legal: 'sonnet',
  writer: 'sonnet',
  researcher: 'sonnet',
  scout: 'haiku',
  archivist: 'haiku',
}

function base(on: On, seen: Record<string, string | undefined>) {
  mock.store(on)
  mock.clock(on)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => {
    seen[e.name] = (e as { model?: string }).model
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [] }))
}

test('every team member is registered with its own default model, and none inherits Ted’s or uses Fable', async ($, on) => {
  const seen: Record<string, string | undefined> = {}
  base(on, seen)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(Object.keys(seen).sort()).toEqual(Object.keys(EXPECTED).sort())
  for (const [name, model] of Object.entries(seen)) {
    expect(model).toBe(EXPECTED[name])
    expect(String(model)).not.toContain('fable')
    expect(model).not.toBe('inherit')
  }
})
