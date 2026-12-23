import type { On, SessionMessage } from 'claude-code'

// ---------------------------------------------------------------------------
// Restore after compaction. A long session is summarized to make room, and a
// summary drops the exact words that matter most: the owner's standing rules,
// the full commit a "ship it" was given for, a pending request's id. This hook
// does two things on the main conversation's compaction:
//   1. tells the summarizer to keep those verbatim;
//   2. once the summary is made, adds one message after it holding the newest
//      entries of the shared handoff log, read fresh from disk, so the session
//      picks up from what was last recorded and not from memory of it.
// It never blocks a compaction: if the log can't be read, the message says so.
// The handoff log is $MAXBOT_HANDOFF_FILE, or ~/handoff/HANDOFF.md.
// ---------------------------------------------------------------------------

export const RESTORE_MARK = '[chief-of-staff: restored after compaction]'
const ENTRIES = 3
const MAX_CHARS = 6000

export const KEEP_INSTRUCTIONS =
  "Keep verbatim, not paraphrased: the owner's standing rules and every later change to them; " +
  'the exact words of any approval such as "ship it" and the number; every pull request number with its full commit and state; ' +
  'ids of pending requests or approvals; what was promised but not yet done; and anything the owner said not to do.'

/** The newest entries of a handoff log: the `## ` blocks after its first `---` line. */
export function latestEntries(log: string, count = ENTRIES): string {
  const start = log.indexOf('\n---\n')
  const body = start === -1 ? log : log.slice(start + 5)
  const blocks = body.split(/\n(?=## )/).map(b => b.trim()).filter(b => b.startsWith('## '))
  const text = blocks.slice(0, count).join('\n\n')
  return text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) + '\n…(cut; read the file for the rest)' : text
}

export function registerRestore(on: On) {
  on('session.compact', async ($, e, next) => {
    if (e.agentId || e.trigger === 'precompute') return next(e) // main conversation only; precompute is kept for later
    const instructions = e.instructions ? `${e.instructions}\n\n${KEEP_INSTRUCTIONS}` : KEEP_INSTRUCTIONS
    const done = await next({ ...e, instructions })
    if (!done.messages) return done

    const path = (await $.env.get('MAXBOT_HANDOFF_FILE')) || `${(await $.env.get('HOME')) ?? ''}/handoff/HANDOFF.md`
    let log = ''
    try {
      log = latestEntries(await $.fs.read(path))
    } catch {
      log = ''
    }
    const text =
      `${RESTORE_MARK}\n` +
      'The conversation above was just compacted. Before any push, merge, deploy or change outside this repository, ' +
      "re-read the owner's standing rules in memory and check the live state (PR head, main, pending requests) instead of trusting the summary.\n\n" +
      (log ? `Newest entries of the handoff log (${path}):\n\n${log}` : `The handoff log could not be read at ${path}.`)
    const restored: SessionMessage = { role: 'user', text, toolUses: [] }
    return { ...done, messages: [...done.messages, restored] }
  }).catch(($, e, next) => next(e)) // a failure here never blocks or changes a compaction: it goes on as the engine had it
}
