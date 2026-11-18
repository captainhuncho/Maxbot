import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

type Hired = { name: string; prompt: string; tools?: string[]; disallowedTools?: string[] }

const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  const agents: Hired[] = []
  const prompts: string[] = []
  let n = 0
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => {
    agents.push(e as unknown as Hired)
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [] }))
  on('prompt.compose', () => ({ sections: [] }) as never)
  on('agent.spawn', (_, e) => {
    prompts.push(e.prompt)
    return { model: 'sonnet', agentId: `a${++n}` }
  })
  on('tool.call', () => ({ result: 'ran' }) as never)
  return { agents, prompts }
}

// Starts an agent and answers its id, or the refusal.
async function spawn($: Engine, subagentType: string, parentAgentId?: string) {
  const out = (await $.agent.spawn({ prompt: 'Do it', subagentType, ...(parentAgentId ? { parentAgentId } : {}) } as never)) as {
    agentId?: string
    deny?: string
  }
  return out.agentId ?? `denied: ${out.deny}`
}
const call = async ($: Engine, agentId: string, tool: string, command?: string) =>
  String((await $.tool.call({ tool, agentId, ...(command ? { command } : {}) } as never)).deny ?? 'ran')

test('Fred and Frank can start helpers, and they and their helpers are held read-only whatever the helper is', async ($, on) => {
  const { agents } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  for (const name of ['archivist', 'scout']) expect(agents.find(a => a.name === name)!.tools).toContain('Agent')

  for (const type of ['chief-of-staff:archivist', 'chief-of-staff:scout']) {
    const lead = await spawn($, type)
    const helper = await spawn($, 'general-purpose', lead)
    const builder = await spawn($, 'chief-of-staff:pho', lead)
    const grandchild = await spawn($, 'general-purpose', helper)

    for (const id of [lead, helper, builder, grandchild]) {
      for (const tool of ['Edit', 'Write', 'NotebookEdit', 'mcp__github__create_pull_request', 'mcp__gmail__send_message']) {
        expect(await call($, id, tool)).toContain('Blocked')
      }
      for (const command of ['rm -rf build', 'touch notes.txt', 'git commit -am x', 'npm install', 'systemctl restart api']) {
        expect(await call($, id, 'Bash', command)).toContain('Blocked')
      }
      for (const tool of ['Read', 'Grep', 'WebFetch', 'mcp__github__list_pull_requests']) expect(await call($, id, tool)).toBe('ran')
      for (const command of ['ls -la', 'git log --oneline -5', 'gh pr list', 'df -h']) expect(await call($, id, 'Bash', command)).toBe('ran')
    }
  }
})

test('a helper is denied every tool its parent is denied, whatever agent type it is', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // Sam may not edit; a builder he starts may not either, nor may its own helper.
  const sam = await spawn($, 'chief-of-staff:tester')
  const samHelper = await spawn($, 'chief-of-staff:pho', sam)
  const samGrandchild = await spawn($, 'general-purpose', samHelper)
  for (const id of [samHelper, samGrandchild]) {
    for (const tool of ['Edit', 'Write', 'NotebookEdit']) expect(await call($, id, tool)).toContain('may not use')
    expect(await call($, id, 'Bash', 'npm test')).toBe('ran')
  }

  // Jessy has no shell; neither has anything she starts.
  const jessy = await spawn($, 'chief-of-staff:designer')
  const jessyHelper = await spawn($, 'chief-of-staff:tester', jessy)
  expect(await call($, jessyHelper, 'Bash', 'ls')).toContain('may not use Bash')
  expect(await call($, jessyHelper, 'Edit')).toContain('may not use Edit')
  expect(await call($, jessyHelper, 'Read')).toBe('ran')

  // Pho, started by Ted, keeps his tools; so does a helper Pho starts.
  const pho = await spawn($, 'chief-of-staff:pho')
  const phoHelper = await spawn($, 'general-purpose', pho)
  for (const id of [pho, phoHelper]) expect(await call($, id, 'Edit')).toBe('ran')
})

test("a helper joins its parent's guard: Ama's, the draft agents' and Popo's", async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const amaHelper = await spawn($, 'general-purpose', await spawn($, 'chief-of-staff:ama'))
  expect(await call($, amaHelper, 'mcp__gmail__send_message')).toContain('Ama reads and drafts only')
  expect(await call($, amaHelper, 'Bash', 'ls')).toContain('Ama reads and drafts only')

  const benHelper = await spawn($, 'general-purpose', await spawn($, 'chief-of-staff:finance'))
  expect(await call($, benHelper, 'mcp__stripe__create_refund')).toContain('Blocked')
  expect(await call($, benHelper, 'Bash', 'ls')).toContain('reads and drafts only')

  const popoHelper = await spawn($, 'chief-of-staff:pho', await spawn($, 'chief-of-staff:popo'))
  expect(await call($, popoHelper, 'Edit')).toContain('Blocked')
  expect(await call($, popoHelper, 'Bash', 'git commit -am x')).toContain('Blocked')

  // Under two guards, both hold: Ama may draft, but not when Fred or Popo started her.
  for (const lead of ['chief-of-staff:archivist', 'chief-of-staff:popo']) {
    const amaUnder = await spawn($, 'chief-of-staff:ama', await spawn($, lead))
    expect(await call($, amaUnder, 'mcp__gmail__create_draft')).toContain('Blocked')
    expect(await call($, amaUnder, 'Bash', 'ls')).toContain('Ama reads and drafts only')
    expect(await call($, amaUnder, 'mcp__gmail__search_threads')).toBe('ran')
  }
  const ama = await spawn($, 'chief-of-staff:ama')
  expect(await call($, ama, 'mcp__gmail__create_draft')).toBe('ran')
})

test('one run may start at most five helpers, helpers of helpers included; Ted is not counted', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const frank = await spawn($, 'chief-of-staff:scout')
  const first = await spawn($, 'general-purpose', frank)
  for (let i = 0; i < 3; i++) expect(await spawn($, 'general-purpose', frank)).not.toContain('denied')
  expect(await spawn($, 'general-purpose', first)).not.toContain('denied')
  expect(await spawn($, 'general-purpose', frank)).toContain('at most 5 helpers')
  expect(await spawn($, 'general-purpose', first)).toContain('at most 5 helpers')

  // Another run has its own count, and Ted's own delegations are never refused.
  const fred = await spawn($, 'chief-of-staff:archivist')
  expect(await spawn($, 'general-purpose', fred)).not.toContain('denied')
  for (let i = 0; i < 8; i++) expect(await spawn($, 'chief-of-staff:researcher')).not.toContain('denied')
})

test('everyone is told to answer the GateGuard question and retry, and never to retry a Blocked refusal', async ($, on) => {
  const { agents, prompts } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(agents.length).toBeGreaterThan(10)
  for (const hire of agents) {
    expect(hire.prompt).toContain('Fact-Forcing Gate')
    expect(hire.prompt).toContain('never retry it or work around it')
  }
  const persona = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'chief-of-staff:persona')?.text ?? ''
  expect(persona).toContain('Fact-Forcing Gate')

  // A helper of any type gets the line with its task; an agent Ted starts has it in its own prompt already.
  const frank = await spawn($, 'chief-of-staff:scout')
  await spawn($, 'general-purpose', frank)
  expect(prompts[0]).toBe('Do it')
  expect(prompts[1]).toContain('Fact-Forcing Gate')
  expect(prompts[1]).toContain('Do it')
})
