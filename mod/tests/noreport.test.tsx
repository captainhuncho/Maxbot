import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  let n = 0
  const toasts: string[] = []
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', () => ({ model: 'sonnet', agentId: `a${++n}` }))
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
  on('tool.call', () => ({ result: 'ran' }) as never)
  return { toasts }
}

async function spawn($: Engine, subagentType: string) {
  const out = (await $.agent.spawn({ prompt: 'Do it', subagentType } as never)) as { agentId?: string }
  return out.agentId!
}
const call = async ($: Engine, agentId: string | undefined, tool: string) =>
  String((await $.tool.call({ tool, ...(agentId ? { agentId } : {}) } as never)).deny ?? 'ran')
const end = ($: Engine, agentId?: string) =>
  $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: `t-${agentId ?? 'main'}`, reason: 'answer', ...(agentId ? { agentId } : {}) } as never)
const missing = async ($: Engine) =>
  String((await $.tool.call({ tool: 'mcp__chief-of-staff__team_log' } as never)).result)
    .split('\n')
    .filter(l => l.includes('no report'))

test('a specialist that ends without SubagentHandback raises one alert naming it', async ($, on) => {
  const { toasts } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const pho = await spawn($, 'chief-of-staff:pho')
  await call($, pho, 'Bash')
  await end($, pho)

  expect(toasts.filter(t => t.includes('no report'))).toHaveLength(1)
  expect(toasts.find(t => t.includes('no report'))).toContain('Pho')
  const lines = await missing($)
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain('pho')
})

test('a specialist that handed back raises no alert, and the next run is checked afresh', async ($, on) => {
  const { toasts } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const frank = await spawn($, 'chief-of-staff:scout')
  expect(await call($, frank, 'SubagentHandback')).toBe('ran')
  await end($, frank)
  expect(toasts.filter(t => t.includes('no report'))).toHaveLength(0)
  expect(await missing($)).toHaveLength(0)

  // A follow-up run of the same agent (Ted's SendMessage) must hand back again.
  await end($, frank)
  expect(toasts.filter(t => t.includes('no report'))).toHaveLength(1)
  expect(toasts.find(t => t.includes('no report'))).toContain('Frank')
})

test("Ted's own turn and an interrupted run raise no alert", async ($, on) => {
  const { toasts } = base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await end($)
  const pho = await spawn($, 'chief-of-staff:pho')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: true, turnId: 't-x', agentId: pho, reason: 'aborted' } as never)
  expect(toasts.filter(t => t.includes('no report'))).toHaveLength(0)
  expect(await missing($)).toHaveLength(0)
})

test('guards and allow-lists are unchanged by the alert', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ama = await spawn($, 'chief-of-staff:ama')
  expect(await call($, ama, 'SubagentHandback')).toBe('ran')
  expect(await call($, ama, 'mcp__gmail__send_message')).toContain('Blocked')
  await end($, ama)
  expect(await call($, ama, 'mcp__gmail__send_message')).toContain('Blocked')
  const popo = await spawn($, 'chief-of-staff:popo')
  expect(await call($, popo, 'Edit')).toContain('Blocked')
  expect(await call($, popo, 'SubagentHandback')).toBe('ran')
})
