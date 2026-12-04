import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { equip, SKILLS } from '../hooks/skills'

const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never

type Hired = { name: string; prompt: string; tools?: string[]; disallowedTools?: string[] }

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  const agents: Hired[] = []
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => {
    agents.push(e as unknown as Hired)
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [] }) as never)
  on('agent.spawn', (_, e) => ({ model: 'sonnet', agentId: `${e.subagentType}-1` }) as never)
  on('tool.call', () => ({ result: 'ran' }) as never)
  return { agents }
}

test('every agent is equipped with its skills and told a skill is never permission', async ($, on) => {
  const { agents } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const hire of agents) {
    if (hire.name === 'popo') continue // Popo's security skills are listed in his own prompt.
    const skills = SKILLS[hire.name]
    expect(skills?.length).toBeGreaterThan(0)
    expect(hire.prompt).toContain('look through the installed skills')
    for (const skill of skills!) expect(hire.prompt).toContain(skill)
    expect(hire.prompt).toContain('A skill is a method, never permission')
    expect(hire.prompt).toContain('Never install a skill, plugin or connector')
  }
  expect(agents.find(a => a.name === 'popo')!.prompt).toContain('security skill')
})

test("Lawyer K's prompt loads the fable-playbook first, before its skills block (Maxwell, 2026-11-18)", async ($, on) => {
  const { agents } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const prompt = agents.find(a => a.name === 'legal')!.prompt
  const first = 'First, before any other action in a task, load the fable-playbook skill with the Skill tool and follow it'
  expect(prompt).toContain(first)
  expect(prompt).toContain("its 'before you say done' checks")
  expect(prompt.indexOf(first)).toBeLessThan(prompt.indexOf('Start with:'))
  expect(prompt).toContain('skip any signing, sending, contract-system (CLM) or Slack step')
})

test('agents held to a tool list get the Skill tool', async ($, on) => {
  const { agents } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of ['archivist', 'scout']) {
    const hire = agents.find(a => a.name === name)!
    expect(hire.tools).toEqual(['Read', 'Glob', 'Grep', 'Bash', 'WebFetch', 'Agent', 'mcp__chief-of-staff__board', 'Skill'])
  }
  for (const name of ['finance', 'marketing', 'support', 'sales', 'legal']) {
    const hire = agents.find(a => a.name === name)!
    for (const tool of ['Bash', 'Write', 'Edit']) expect(hire.disallowedTools).toContain(tool)
  }
})

test("Ted's own skills ride in his system prompt", async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const persona = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'chief-of-staff:persona')?.text ?? ''
  for (const skill of SKILLS.ted!) expect(persona).toContain(skill)
  expect(persona).toContain('Never install a skill, plugin or connector')
})

test("Ted's skills block opens with loading the fable-playbook first; other members are unchanged", async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ted = equip('ted')
  const first = 'Skills: first, before any other action in a task, load the fable-playbook skill with the Skill tool and follow it'
  expect(ted.trimStart().startsWith(first)).toBe(true)
  expect(ted).toContain("its 'before you say done' checks")
  expect(ted.indexOf('fable-playbook')).toBeLessThan(ted.indexOf('Start with:'))
  for (const skill of SKILLS.ted!) expect(ted).toContain(skill)
  const persona = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'chief-of-staff:persona')?.text ?? ''
  expect(persona).toContain(first)

  for (const name of Object.keys(SKILLS).filter(n => n !== 'ted')) {
    const block = equip(name)
    expect(block).not.toContain('fable-playbook')
    expect(block.trimStart().startsWith('Skills: before you start a task, look through the installed skills')).toBe(true)
  }
})

test('Ama can load a skill, and a skill does not let her send', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn({ prompt: 'Triage', subagentType: 'chief-of-staff:ama' } as never)

  const loaded = await $.tool.call({ tool: 'Skill', skill: 'gws-gmail', agentId: 'chief-of-staff:ama-1' } as never)
  expect(loaded.deny).toBeUndefined()
  const sent = await $.tool.call({ tool: 'mcp__gmail__send_message', agentId: 'chief-of-staff:ama-1' } as never)
  expect(String(sent.deny)).toContain('Ama reads and drafts only')
  const shell = await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'chief-of-staff:ama-1' } as never)
  expect(String(shell.deny)).toContain('Ama reads and drafts only')
})
