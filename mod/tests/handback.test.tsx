import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  let n = 0
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', () => ({ model: 'sonnet', agentId: `a${++n}` }))
  on('tool.call', () => ({ result: 'ran' }) as never)
}

async function spawn($: Engine, subagentType: string, parentAgentId?: string) {
  const out = (await $.agent.spawn({ prompt: 'Do it', subagentType, ...(parentAgentId ? { parentAgentId } : {}) } as never)) as {
    agentId?: string
  }
  return out.agentId!
}
const call = async ($: Engine, agentId: string, tool: string) => String((await $.tool.call({ tool, agentId } as never)).deny ?? 'ran')

// The report to the parent is the one thing a held agent must always be able to do.
// SubagentHandback has no recipient: it can only reach the agent that started the run.
const HELD = ['ama', 'archivist', 'scout', 'popo', 'finance', 'marketing', 'support', 'sales', 'tester', 'designer']

test('every held agent and its helper can hand its report back, and still cannot send or write', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of HELD) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) {
      expect(await call($, id, 'SubagentHandback')).toBe('ran')
      // Sam and Jessy are held by their tool bans, not a connector guard, so Edit is the check for them.
      const closed = name === 'tester' || name === 'designer' ? 'Edit' : 'mcp__gmail__send_message'
      expect(await call($, id, closed)).toContain('Blocked')
    }
  }
})

test('SendMessage stays closed for the read-only and inbox agents: it can reach other sessions, not just the parent', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of ['ama', 'archivist', 'scout', 'popo']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) expect(await call($, id, 'SendMessage')).toContain('Blocked')
  }
})

// A long run that ends with its report as plain text delivers nothing: every brief must say so, and Ted must chase it.
const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never
const MEMBERS = ['pho', 'ama', 'archivist', 'scout', 'popo', 'finance', 'marketing', 'support', 'sales', 'tester', 'designer', 'researcher', 'writer']

test('every registered member is told its report reaches Ted only through SubagentHandback', async ($, on) => {
  const prompts: Record<string, string> = {}
  mock.store(on)
  mock.clock(on)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => {
    prompts[e.name] = (e as { prompt: string }).prompt
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [] }) as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(Object.keys(prompts).sort()).toEqual([...MEMBERS].sort())
  for (const name of MEMBERS) {
    const p = prompts[name]!
    expect(p).toContain('Your report reaches Ted only through the SubagentHandback tool.')
    expect(p).toContain('End every run by calling SubagentHandback with your whole report')
    expect(p).toContain('text you write without it is not delivered')
    expect(p).toContain('If the call is refused, say so in your final text.')
  }

  const persona = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'chief-of-staff:persona')?.text ?? ''
  expect(persona).toContain('When a specialist ends without delivering one, message that agent once')
  expect(persona).toContain('If it still does not arrive, tell Maxwell')
})
