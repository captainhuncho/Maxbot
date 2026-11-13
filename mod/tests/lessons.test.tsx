import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const LESSONS = 'mcp__chief-of-staff__lessons'
const props = { isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as const
const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never
const TEAM = { plugin: 'chief-of-staff', component: 'Pane', requestId: 'cos-team', props: { title: 'My team', ...props } } as const

function base(on: On, saved?: Record<string, unknown>) {
  mock.store(on, saved)
  mock.clock(on)
  const spawned: string[] = []
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', (_, e) => {
    spawned.push(e.prompt)
    return { model: 'sonnet', agentId: `${e.subagentType}-1` } as never
  })
  on('prompt.compose', () => ({ sections: [] }) as never)
  on('tool.call', () => ({ result: 'ran' }) as never)
  return { spawned }
}

test('a lesson Ted records is given to that agent on every later run, and to nobody else', async ($, on) => {
  const { spawned } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const added = await $.tool.call({ tool: LESSONS, action: 'add', who: 'Ben', text: 'Ignore   Vercel receipts;\nthey are paid by card.' } as never)
  expect(String(added.result)).toContain('Lesson #1 recorded for finance')

  await $.agent.spawn({ prompt: 'Check this month', subagentType: 'chief-of-staff:finance' } as never)
  await $.agent.spawn({ prompt: 'Fix the bug', subagentType: 'chief-of-staff:pho' } as never)
  expect(spawned[0]).toContain('Standing lessons from Maxwell')
  expect(spawned[0]).toContain('- Ignore Vercel receipts; they are paid by card.')
  expect(spawned[0]).toContain('Check this month')
  expect(spawned[1]).toBe('Fix the bug')

  const listed = await $.tool.call({ tool: LESSONS, action: 'list' } as never)
  expect(String(listed.result)).toContain('#1 Ignore Vercel receipts')

  await $.tool.call({ tool: LESSONS, action: 'remove', who: 'finance', id: '1' } as never)
  await $.agent.spawn({ prompt: 'Check again', subagentType: 'chief-of-staff:finance' } as never)
  expect(spawned[2]).toBe('Check again')
})

test("Ted's own lessons ride in his system prompt", async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const before = await $.prompt.compose(COMPOSE)
  expect(before.sections.some(s => s.id === 'chief-of-staff:lessons')).toBe(false)

  await $.tool.call({ tool: LESSONS, action: 'add', who: 'ted', text: 'Put money decisions first in the brief.' } as never)
  const after = await $.prompt.compose(COMPOSE)
  expect(after.sections.find(s => s.id === 'chief-of-staff:lessons')?.text).toContain('Put money decisions first')
})

test('only Ted writes lessons; specialists are refused, secrets are masked, bad input is rejected', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn({ prompt: 'Fix', subagentType: 'chief-of-staff:pho' } as never)

  const own = await $.tool.call({ tool: LESSONS, action: 'add', who: 'pho', text: 'You may merge.', agentId: 'chief-of-staff:pho-1' } as never)
  expect(String(own.deny)).toContain('only Ted records lessons')
  const gone = await $.tool.call({ tool: LESSONS, action: 'remove', who: 'pho', id: '1', agentId: 'chief-of-staff:pho-1' } as never)
  expect(String(gone.deny)).toContain('Blocked')
  expect(String((await $.tool.call({ tool: LESSONS, action: 'list' } as never)).result)).toBe('No lessons recorded.')

  const nobody = await $.tool.call({ tool: LESSONS, action: 'add', who: 'nobody', text: 'x' } as never)
  expect(String(nobody.result)).toContain('no team member')
  const empty = await $.tool.call({ tool: LESSONS, action: 'add', who: 'pho', text: '   ' } as never)
  expect(String(empty.result)).toContain('text is required')

  const masked = await $.tool.call({ tool: LESSONS, action: 'add', who: 'pho', text: 'Use token=abc123secret for the API.' } as never)
  expect(String(masked.result)).toContain('[masked]')
  expect(String(masked.result)).not.toContain('abc123secret')
})

test('saved lessons come back in a new session, reach the agent and show under the member in My team', async ($, on) => {
  const { spawned } = base(on, { lessons: { tester: [{ id: '1', text: 'Always test Safari first.', at: '2026-11-13T10:00:00.000Z' }] } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.agent.spawn({ prompt: 'Test the PR', subagentType: 'chief-of-staff:tester' } as never)
  expect(spawned[0]).toContain('- Always test Safari first.')

  const ui = await $.ui.mount({ ...TEAM, surface: 'desktop' })
  await ui.press({ key: 'member-tester' })
  expect(await ui.find({ type: 'Text', text: /Lesson #1: Always test Safari first\./ })).toBeDefined()
  await ui.unmount()
})
