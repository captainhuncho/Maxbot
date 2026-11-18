import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const props = { isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } as const
const TEAM = { plugin: 'chief-of-staff', component: 'Pane', requestId: 'cos-team', props: { title: 'My team', ...props } } as const
const JOBS = { plugin: 'chief-of-staff', component: 'Pane', requestId: 'cos-jobs', props: { title: 'Scheduled jobs', ...props } } as const

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  const opened: string[] = []
  const filled: string[] = []
  on('tool.register', () => ({ value: { tool: 'mcp__chief-of-staff__board' } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => {
    filled.push(e.text)
    return { isFilled: true } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', (_, e) => ({ model: 'sonnet', agentId: e.subagentType === 'chief-of-staff:pho' ? 'pho-1' : 'x-1' }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
  on('tool.call', () => ({ result: 'ran' }) as never)
  return { opened, filled }
}

test('My team lists everyone, shows who is working and their latest report', async ($, on) => {
  const { opened, filled } = base(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(opened).toContain('cos-team')
  expect(opened).toContain('cos-jobs')

  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...TEAM, surface })
    for (const name of ['Ted', 'Pho', 'Ama', 'Fred', 'Frank', 'Popo', 'Ben', 'Mimi', 'Paul', 'Kojo', 'Lawyer K', 'Sam', 'Jessy']) {
      expect(await ui.find({ type: 'Text', text: new RegExp(`^${name}$`) })).toBeDefined()
    }
    expect(await ui.find({ type: 'Text', text: /0 working/ })).toBeDefined()
    await ui.unmount()
  }

  await $.tool.call({ tool: 'mcp__chief-of-staff__board', action: 'add', title: 'Fix login bug', owner: 'pho', status: 'doing' } as never)
  await $.agent.spawn({ prompt: 'Fix the login bug', description: 'Fix login bug', subagentType: 'chief-of-staff:pho' } as never)

  let ui = await $.ui.mount({ ...TEAM, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /1 working/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Working on: Fix login bug/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1 open/ })).toBeDefined()
  await ui.unmount()

  await $.turn.complete({ answer: 'Draft PR #12 is up with the fix.\nTests pass.', durationMs: 5, isAborted: false, turnId: 't1', agentId: 'pho-1', reason: 'answer' } as never)
  ui = await $.ui.mount({ ...TEAM, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /0 working/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Draft PR #12 is up with the fix\./ })).toBeDefined()

  // Open Pho: tasks show, and Talk to fills the prompt for Ted to delegate.
  await ui.press({ key: 'member-pho' })
  expect(await ui.find({ type: 'Text', text: /#1 Fix login bug/ })).toBeDefined()
  await ui.press({ key: 'talk-pho' })
  expect(filled[0]).toContain('chief-of-staff:pho')
  await ui.unmount()
})

test('Scheduled jobs shows Ted’s routines and runs one on demand', async ($, on) => {
  base(on)
  const ran: string[] = []
  on('command.run', { command: 'ted-brief' }, (_, e) => {
    ran.push(e.command)
    return { text: 'ok' }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...JOBS, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Morning brief/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Daily 17:43/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Hourly/ })).toBeDefined()
  await ui.press({ key: 'run-ted-brief' })
  expect(ran).toEqual(['ted-brief'])
  await ui.unmount()
})
