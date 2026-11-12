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

test('Pho is on the team and the hard stops hold for everyone', async ($, on) => {
  mock.store(on)
  const agents: string[] = []
  on('tool.register', () => ({ value: { tool: 'mcp__chief-of-staff__board' } }))
  on('agent.register', (_, e) => {
    agents.push(e.name)
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: 'ran' }) as never)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(agents).toContain('pho')

  for (const command of ['git push origin main', 'git push -u origin HEAD:main', 'gh pr merge 12', 'cat .env']) {
    const r = await $.tool.call({ tool: 'Bash', command } as never)
    expect(String(r.deny)).toContain('Blocked')
  }
  for (const command of ['git push -u origin pho/fix-login', 'gh pr create --draft', 'cat .env.example']) {
    const r = await $.tool.call({ tool: 'Bash', command } as never)
    expect(r.deny).toBeUndefined()
  }
  const env = await $.tool.call({ tool: 'Read', file_path: '/repo/service/.env' } as never)
  expect(String(env.deny)).toContain('Blocked')
  const merge = await $.tool.call({ tool: 'mcp__github__merge_pull_request' } as never)
  expect(String(merge.deny)).toContain('Blocked')
})
