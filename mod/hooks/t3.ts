import type { EngineInterface } from 'claude-code'

// ---------------------------------------------------------------------------
// Did Maxwell type this in T3 Code?
//
// T3 Code starts Claude through the Agent SDK, so everything it sends arrives
// with the origin 'sdk': Maxwell's typing, its own pull request updates, and
// messages other agents send to the thread. The origin alone therefore proves
// nothing. T3 keeps its own record of who wrote each message, and that is what
// is read here (read-only). Anything unexpected answers nothing.
//
// A record is only ever proof of the message it is. It is read together with
// the row's own identity, so the caller can hold it against one message and no
// other: the same record cannot be read again later and stand for something
// that arrived after it.
// ---------------------------------------------------------------------------

const SQLITE = '/usr/bin/sqlite3'
const STATE_DB = '.t3/userdata/statev2.sqlite'
const TIMEOUT_MS = 5000
// A thread id goes into the query text, so only these characters are allowed.
const THREAD_ID = /^[\w:.-]{1,200}$/
// Where a person types in T3: its app or web page, and its phone app. An agent's
// message is 'mcp' or 'server'; imported history is 'server' too, even when marked as the user's.
const TYPED_IN = new Set(['web', 'mobile'])

export type T3Message = {
  /** That row's own identity (its rowid and time): no two messages share it. */
  key: string
  /** The words T3 recorded for it. */
  text: string
}

/**
 * The newest incoming message of this T3 thread, and only when T3's record says
 * the user wrote it in T3's own app. Nothing otherwise: no record, no tool, an
 * unreadable answer, a thread id that is not plain, and anyone else's message
 * all answer undefined, so an error never reads as proof.
 */
export async function typedInT3($: EngineInterface): Promise<T3Message | undefined> {
  try {
    const thread = await $.env.get('T3CODE_THREAD_ID')
    const home = await $.env.get('HOME')
    if (!home || !thread || !THREAD_ID.test(thread)) return undefined
    const query =
      'SELECT rowid, created_at, payload_json FROM orchestration_v2_projection_messages ' +
      `WHERE thread_id = '${thread}' AND role = 'user' ORDER BY created_at DESC, rowid DESC LIMIT 1`
    const { exitCode, stdout } = await $.process.run([SQLITE, '-readonly', '-init', '/dev/null', `${home}/${STATE_DB}`, query], {
      timeoutMs: TIMEOUT_MS,
    })
    if (exitCode !== 0) return undefined
    // sqlite3 answers one row as rowid|created_at|payload_json. Neither a rowid nor a
    // timestamp holds a '|', so the payload is everything after the second one.
    const [rowid = '', at = '', ...rest] = stdout.trim().split('|')
    if (!/^\d+$/.test(rowid) || !at) return undefined
    const message = JSON.parse(rest.join('|')) as { createdBy?: unknown; creationSource?: unknown; text?: unknown } | null
    if (!message || typeof message !== 'object') return undefined
    if (message.createdBy !== 'user') return undefined
    if (typeof message.creationSource !== 'string' || !TYPED_IN.has(message.creationSource)) return undefined
    if (typeof message.text !== 'string') return undefined
    return { key: `${rowid}|${at}`, text: message.text }
  } catch {
    // No record, no tool or an unreadable answer: not proven to be him, so nothing.
    return undefined
  }
}
