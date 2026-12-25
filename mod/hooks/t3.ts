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
//
// Three answers, never two: a row of his, no such row, or the record could not
// be read. "Could not be read" must not read as "no row", or a failed read
// would leave the caller with nothing noted and its guard proving on text alone.
// ---------------------------------------------------------------------------

const SQLITE = '/usr/bin/sqlite3'
const STATE_DB = '.t3/userdata/statev2.sqlite'
const TIMEOUT_MS = 5000
// A thread id goes into the query text, so only these characters are allowed.
const THREAD_ID = /^[\w:.-]{1,200}$/
// T3's own id for the message (its primary key). Text, so a row's identity survives
// a VACUUM; only plain ids are accepted, since a '|' in one would break the parse below.
const MESSAGE_ID = /^[\w:.-]{1,200}$/
// Where a person types in T3: its app or web page, and its phone app. An agent's
// message is 'mcp' or 'server'; imported history is 'server' too, even when marked as the user's.
const TYPED_IN = new Set(['web', 'mobile'])

export type T3Message = {
  /** T3's own id for that message: no two messages share it, and a VACUUM cannot move it. */
  key: string
  /** The words T3 recorded for it. */
  text: string
}

/**
 * What T3's record says about the newest incoming message of this thread.
 * `ok` with a message: T3 says the user typed it in T3's own app. `ok` with
 * none: there is no such row (an empty thread, or the newest one is somebody
 * else's). Not `ok`: the record could not be read at all — no tool, a locked or
 * unreadable database, a timeout, an answer that does not parse, or no thread
 * to read ('absent'). A failed read never reads as proof, and never as "no row".
 */
export type T3Read = { ok: true; message?: T3Message } | { ok: false; reason: 'read' | 'absent' }

export async function typedInT3($: EngineInterface): Promise<T3Read> {
  try {
    const thread = await $.env.get('T3CODE_THREAD_ID')
    const home = await $.env.get('HOME')
    if (!home || !thread || !THREAD_ID.test(thread)) return { ok: false, reason: 'absent' }
    // T3 keeps a partial index on (thread_id, updated_at DESC, message_id DESC) where
    // role = 'user', so this order reads the index instead of scanning 179 MB. A row can be
    // updated after it is written, so "newest" here is by last change, not by creation.
    // streaming = 0: T3's own triggers only act on finished rows, so neither does this.
    const query =
      'SELECT message_id, updated_at, payload_json FROM orchestration_v2_projection_messages ' +
      `WHERE thread_id = '${thread}' AND role = 'user' AND streaming = 0 ` +
      'ORDER BY updated_at DESC, message_id DESC LIMIT 1'
    // file:...?immutable=1, not -readonly: the database is in WAL mode with no -shm file
    // beside it, and a read-only open cannot create the one it would need, which fails as
    // "unable to open database file (14)". immutable=1 opens the file as a fixed snapshot.
    const db = `file:${home}/${STATE_DB}?immutable=1`
    const { exitCode, stdout } = await $.process.run([SQLITE, '-init', '/dev/null', db, query], { timeoutMs: TIMEOUT_MS })
    if (exitCode !== 0) return { ok: false, reason: 'read' }
    const answer = stdout.trim()
    // No row of his in this thread yet: an answer, not a failure.
    if (!answer) return { ok: true }
    // sqlite3 answers one row as message_id|updated_at|payload_json. A message id holding
    // a '|' is refused above, and a timestamp holds none, so the payload is the rest.
    const [id = '', at = '', ...rest] = answer.split('|')
    if (!MESSAGE_ID.test(id) || !at) return { ok: false, reason: 'read' }
    const message = JSON.parse(rest.join('|')) as { createdBy?: unknown; creationSource?: unknown; text?: unknown } | null
    if (!message || typeof message !== 'object') return { ok: false, reason: 'read' }
    // Strict on purpose, and checked against the real rows (590 user-role rows: user/web 265,
    // user/mobile 102, agent/server 99, agent/mcp 76, user/server 46, agent/provider 2). Both
    // fields are always present, so strictness refuses nothing genuine. The 46 user/server
    // rows are the app's own messages in his name (notifications, relayed reports, replays):
    // leaving 'server' out of TYPED_IN is what stops those proving a ship-it. Never widen it.
    if (message.createdBy !== 'user') return { ok: true }
    if (typeof message.creationSource !== 'string' || !TYPED_IN.has(message.creationSource)) return { ok: true }
    if (typeof message.text !== 'string') return { ok: true }
    return { ok: true, message: { key: id, text: message.text } }
  } catch {
    // No record, no tool or an unreadable answer: not proven to be him, and not proven absent.
    return { ok: false, reason: 'read' }
  }
}
