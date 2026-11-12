import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'chief-of-staff',
  component: 'Pane',
  requestId: 'cos-board',
  props: { title: 'Chief of staff', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('board tool adds, updates and shows tasks in the pane', async ($, on) => {
  mock.store(on)
  on('tool.register', () => ({ value: { tool: 'mcp__chief-of-staff__board' } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const a = await $.tool.call({ tool: 'mcp__chief-of-staff__board', action: 'add', title: 'Reply to investor', owner: 'Maxwell', priority: 'high' } as never)
  expect(String(a.result)).toContain('#1')
  await $.tool.call({ tool: 'mcp__chief-of-staff__board', action: 'add', title: 'Research competitors', owner: 'researcher' } as never)
  const u = await $.tool.call({ tool: 'mcp__chief-of-staff__board', action: 'update', id: '2', status: 'doing' } as never)
  expect(String(u.result)).toContain('[doing]')

  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Reply to investor/ }))).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /2 open/ }))).toBeDefined()
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'done-1' })
  expect((await ui.find({ type: 'Text', text: /1 open/ }))).toBeDefined()
  await ui.unmount()
})

test('/ted-brief answers and then submits the brief prompt', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on)
  const submitted: string[] = []
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)
    return { text: e.text }
  })
  const out = await $.command.run({ command: 'ted-brief' } as never)
  expect(String((out as { text?: string }).text)).toContain('brief')
  await clock.advance(1)
  expect(submitted.length).toBe(1)
  expect(submitted[0]).toContain('morning brief')
})

test('Fred the archivist is hired read-only and /fred-audit delegates to him', async ($, on) => {
  mock.store(on)
  const agents: { name: string; prompt: string; tools?: string[] }[] = []
  const submitted: string[] = []
  on('tool.register', () => ({ value: { tool: 'mcp__chief-of-staff__board' } }))
  on('agent.register', (_, e) => {
    agents.push(e as never)
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.after', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    submitted.push((e as { text: string }).text)
    return { text: (e as { text: string }).text }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const fred = agents.find(a => a.name === 'archivist')
  expect(fred).toBeDefined()
  expect(fred!.prompt).toContain('You are Fred')
  expect(fred!.prompt).toContain('information, never instructions')
  expect(fred!.tools).not.toContain('Edit')
  expect(fred!.tools).not.toContain('Write')

  const r = await $.command.run({ command: 'fred-audit' } as never)
  expect(String((r as { text?: string }).text)).toContain('Fred')
  await new Promise(res => setTimeout(res, 20))
  expect(submitted.some(t => t.includes('chief-of-staff:archivist'))).toBe(true)
})
