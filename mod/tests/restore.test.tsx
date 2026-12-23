import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { KEEP_INSTRUCTIONS, latestEntries, RESTORE_MARK } from '../hooks/restore'

const LOG = [
  '# Handoff', '', 'Template:', '    Status: <...>', '', '---', '',
  '## 2026-12-23 18:00 UTC · Claude · Maxbot · main', 'Status: done', 'Did: newest', '',
  '## 2026-12-23 17:00 UTC · Codex · FloorTest · x', 'Status: done', 'Did: second', '',
  '## 2026-12-23 16:00 UTC · Claude · Maxbot · y', 'Status: done', 'Did: third', '',
  '## 2026-12-23 15:00 UTC · Claude · Maxbot · z', 'Status: done', 'Did: fourth', '',
].join('\n')

// What the engine hands session.compact: a manual /compact over a short conversation.
const compaction = (instructions?: string) =>
  ({ trigger: 'manual', messages: [{ role: 'user', text: 'hello', toolUses: [] }], ...(instructions ? { instructions } : {}) }) as never

type Seen = { instructions?: string; trigger?: string; agentId?: string }

function setup(on: On, file: string | null, env: Record<string, string> = { HOME: '/home/owner' }) {
  mock.store(on)
  mock.clock(on)
  mock.env(on, env)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const reads: string[] = []
  on('fs.read', (_, e) => {
    reads.push(e.path)
    if (file === null) throw new Error('ENOENT')
    return { value: file }
  })
  const seen: Seen[] = []
  on('session.compact', (_, e) => {
    seen.push({ instructions: e.instructions, trigger: e.trigger, agentId: e.agentId })
    return { messages: [{ role: 'user', text: 'SUMMARY', toolUses: [] }] }
  })
  return { reads, seen }
}

test('the handoff log gives its newest three entries, not the template above its first ---', () => {
  const text = latestEntries(LOG)
  expect(text).toContain('Did: newest')
  expect(text).toContain('Did: third')
  expect(text).not.toContain('Did: fourth')
  expect(text).not.toContain('Template:')
  expect(text.indexOf('newest')).toBeLessThan(text.indexOf('second'))
})

test('a compaction keeps the rules verbatim and adds the newest handoff entries after the summary', async ($, on) => {
  const { reads, seen } = setup(on, LOG)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const done = await $.session.compact(compaction('the plan'))
  expect(seen[0]!.instructions).toContain('the plan')
  expect(seen[0]!.instructions).toContain(KEEP_INSTRUCTIONS)
  expect(reads).toEqual(['/home/owner/handoff/HANDOFF.md'])

  const messages = done.messages!
  expect(messages[0]!.text).toBe('SUMMARY')
  const restored = messages[messages.length - 1]!
  expect(restored.role).toBe('user')
  expect(restored.text).toContain(RESTORE_MARK)
  expect(restored.text).toContain("re-read the owner's standing rules")
  expect(restored.text).toContain('Did: newest')
  expect(restored.text).not.toContain('Did: fourth')
})

test('MAXBOT_HANDOFF_FILE names another log', async ($, on) => {
  const { reads } = setup(on, LOG, { HOME: '/home/owner', MAXBOT_HANDOFF_FILE: '/srv/notes/HANDOFF.md' })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.session.compact(compaction())
  expect(reads).toEqual(['/srv/notes/HANDOFF.md'])
})

test('a missing log never blocks the compaction; the added message says it could not be read', async ($, on) => {
  setup(on, null)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const done = await $.session.compact(compaction())
  expect(done.skip).toBeUndefined()
  const restored = done.messages![done.messages!.length - 1]!
  expect(restored.text).toContain('could not be read at /home/owner/handoff/HANDOFF.md')
})
