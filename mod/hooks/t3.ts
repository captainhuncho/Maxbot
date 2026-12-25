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
const TEST = '/bin/test'
const STATE_DB = '.t3/userdata/statev2.sqlite'
const TIMEOUT_MS = 5000
// A thread id goes into the query text, so only these characters are allowed. JavaScript's `$`
// without the m flag matches at the very end only, so "abc\n" is already refused by the class
// above (unlike Python and PCRE, where `$` also matches before one trailing newline); the
// explicit test keeps that true whoever edits the pattern next.
const THREAD_ID = /^[\w:.-]{1,200}$/
const LINE_BREAK = /[\r\n]/
// T3's own id for the message (its primary key). Text, so a row's identity survives
// a VACUUM; only plain ids are accepted, since a '|' in one would break the parse below.
const MESSAGE_ID = /^[\w:.-]{1,200}$/
// Where a person types in T3: its app or web page, and its phone app. An agent's
// message is 'mcp' or 'server'; imported history is 'server' too, even when marked as the user's.
const TYPED_IN = new Set(['web', 'mobile'])

export type T3Message = {
  /** T3's own id for that message: no two messages share it, and a VACUUM cannot move it. */
  key: string
  /** When T3 wrote that row, as T3 wrote it. Never changes, so a boundary can rest on it. */
  created: string
  /** The words T3 recorded for it. */
  text: string
  /** Whether T3's record says the user typed this one in T3's own app. */
  isHis: boolean
}

/**
 * What T3's record says about the newest incoming message of this thread.
 * `ok` with a row: that is T3's newest, with `isHis` saying whether T3's record
 * says the user typed it in T3's own app. The row comes back either way, so the
 * caller can mark how far it has read even when the newest message is somebody
 * else's. `ok` with none: an empty thread. Not `ok`: the record could not be
 * read at all — no tool, a locked or unreadable database, a timeout, an answer
 * that does not parse, or no thread to read ('absent'). A failed read never
 * reads as proof, and never as "no row".
 */
export type T3Read = { ok: true; newest?: T3Message } | { ok: false; reason: 'read' | 'absent' }

/** sqlite3 against one form of the database. Nothing when it cannot be opened or run. */
async function query($: EngineInterface, db: string, sql: string): Promise<string | undefined> {
  const out = await $.process.run([SQLITE, '-init', '/dev/null', db, sql], { timeoutMs: TIMEOUT_MS }).catch(() => undefined)
  return out && out.exitCode === 0 ? out.stdout : undefined
}

/**
 * Whether frames are waiting in a -wal beside the database, which a snapshot cannot see.
 * `test -s` answers 0 for a file with content and 1 for one that is absent or empty, and both
 * of those mean no frames waiting. Anything else — another exit code, no tool, a timeout —
 * cannot tell, and "cannot tell" counts as waiting, since stopping a blind snapshot is the
 * whole point of the check. The -wal sits in the same directory as the database, so a read the
 * database's own open would survive but this one would not is not a case that arises.
 */
async function isWaiting($: EngineInterface, home: string): Promise<boolean> {
  const out = await $.process
    .run([TEST, '-s', `${home}/${STATE_DB}-wal`], { timeoutMs: TIMEOUT_MS })
    .catch(() => undefined)
  return out?.exitCode === 1 ? false : true
}

/**
 * The query's answer, read in the one way that can see what was just typed.
 *
 * `-readonly` fails outright on this database ("unable to open database file (14)"): it is in
 * WAL mode, and a read-only open cannot create the -shm it needs. `mode=ro` attaches to the
 * -shm T3 keeps while it is running, so it reads the -wal too, which is where a message typed
 * seconds ago still sits. Only when that fails — T3 is not running, so there is no -shm — does
 * this fall back to `immutable=1`, a fixed snapshot of the main database; and it refuses to use
 * that snapshot while a -wal is waiting beside the file, because committed rows would then be
 * invisible and an older row would read as the newest. Both ways answer nothing on any failure.
 */
async function newest($: EngineInterface, home: string, sql: string): Promise<string | undefined> {
  const live = await query($, `file:${home}/${STATE_DB}?mode=ro`, sql)
  if (live !== undefined) return live
  if (await isWaiting($, home)) return undefined
  const snapshot = await query($, `file:${home}/${STATE_DB}?immutable=1`, sql)
  // T3 may have written frames while that snapshot was being read, which the snapshot did not
  // see: asking again afterwards is what makes the check cover the open as well as precede it.
  return (await isWaiting($, home)) ? undefined : snapshot
}

/**
 * The newest creation time of any message of this thread the user is recorded as having sent:
 * the line a session draws behind itself. Nothing T3 already held was created after it, so a
 * row at or before it can never prove a message in this session, whenever it becomes visible
 * and whatever happens to its updated_at. `ok` with '' is a thread with no such row yet.
 * Not `ok` has the same meaning as everywhere else here: nothing was read, so nothing counts.
 */
export async function boundInT3($: EngineInterface): Promise<{ ok: true; created: string } | { ok: false; reason: 'read' | 'absent' }> {
  try {
    const where = await place($)
    if (!where) return { ok: false, reason: 'absent' }
    // The same partial index serves this: thread_id is its first column, so it reads that
    // thread's user rows alone, not the table. streaming = 0 as in the row read below: a row
    // still being written would otherwise raise the line and refuse the finished row that
    // shares its created_at.
    const sql =
      'SELECT max(created_at) FROM orchestration_v2_projection_messages ' +
      `WHERE thread_id = '${where.thread}' AND role = 'user' AND streaming = 0`
    const stdout = await newest($, where.home, sql)
    if (stdout === undefined) return { ok: false, reason: 'read' }
    const created = stdout.trim()
    // A '|' would be read as a field edge wherever this value is held against a row's own.
    if (created.includes('|')) return { ok: false, reason: 'read' }
    return { ok: true, created }
  } catch {
    return { ok: false, reason: 'read' }
  }
}

/**
 * The message that started the run T3 is running now: T3 writes a message the instant it is
 * sent and starts the run after it, so the message in hand is already in the record — and
 * already inside any line drawn at session start, which would refuse it for ever. Its own run
 * row names it, so it can be allowed by name, once, while everything older stays refused.
 *
 * Nothing on any failure: no run row, an unreadable answer, or an id that is not a plain id.
 * The caller refuses when it cannot be told which message is in hand.
 */
export async function triggerInT3($: EngineInterface): Promise<{ ok: true; key: string } | { ok: false; reason: 'read' | 'absent' }> {
  try {
    const where = await place($)
    if (!where) return { ok: false, reason: 'absent' }
    // ordinal is T3's own per-thread run counter, and its index on (thread_id, ordinal) serves
    // this, so the newest run of this thread is read without a scan.
    const sql =
      "SELECT json_extract(payload_json, '$.userMessageId') FROM orchestration_v2_projection_runs " +
      `WHERE thread_id = '${where.thread}' ORDER BY ordinal DESC LIMIT 1`
    const stdout = await newest($, where.home, sql)
    if (stdout === undefined) return { ok: false, reason: 'read' }
    const key = stdout.trim()
    if (!MESSAGE_ID.test(key)) return { ok: false, reason: 'read' }
    return { ok: true, key }
  } catch {
    return { ok: false, reason: 'read' }
  }
}

/** Where to read, and under which thread, or nothing when this is not a T3 session. */
async function place($: EngineInterface): Promise<{ home: string; thread: string } | undefined> {
  const thread = await $.env.get('T3CODE_THREAD_ID')
  const home = await $.env.get('HOME')
  if (!home || !thread || !THREAD_ID.test(thread) || LINE_BREAK.test(thread)) return undefined
  return { home, thread }
}

export async function typedInT3($: EngineInterface): Promise<T3Read> {
  try {
    const where = await place($)
    if (!where) return { ok: false, reason: 'absent' }
    const { home, thread } = where
    // T3 keeps a partial index on (thread_id, updated_at DESC, message_id DESC) where
    // role = 'user', so this order reads the index instead of scanning 179 MB. updated_at can
    // change after a row is written, which is why it orders the read but never bounds it: the
    // caller bounds on created_at, which T3 never changes.
    // streaming = 0: T3's own triggers only act on finished rows, so neither does this.
    const sql =
      'SELECT message_id, created_at, payload_json FROM orchestration_v2_projection_messages ' +
      `WHERE thread_id = '${thread}' AND role = 'user' AND streaming = 0 ` +
      'ORDER BY updated_at DESC, message_id DESC LIMIT 1'
    const stdout = await newest($, home, sql)
    if (stdout === undefined) return { ok: false, reason: 'read' }
    const answer = stdout.trim()
    // No row of his in this thread yet: an answer, not a failure.
    if (!answer) return { ok: true }
    // sqlite3 answers one row as message_id|created_at|payload_json. A message id holding
    // a '|' is refused above, and a timestamp holds none, so the payload is the rest.
    const [id = '', created = '', ...rest] = answer.split('|')
    if (!MESSAGE_ID.test(id) || !created) return { ok: false, reason: 'read' }
    const message = JSON.parse(rest.join('|')) as { createdBy?: unknown; creationSource?: unknown; text?: unknown } | null
    if (!message || typeof message !== 'object') return { ok: false, reason: 'read' }
    // Strict on purpose, and checked against the real rows (590 user-role rows: user/web 265,
    // user/mobile 102, agent/server 99, agent/mcp 76, user/server 46, agent/provider 2). Both
    // fields are always present, so strictness refuses nothing genuine. The 46 user/server
    // rows are the app's own messages in his name (notifications, relayed reports, replays):
    // leaving 'server' out of TYPED_IN is what stops those proving a ship-it. Never widen it.
    const isHis =
      message.createdBy === 'user' && typeof message.creationSource === 'string' && TYPED_IN.has(message.creationSource)
    return { ok: true, newest: { key: id, created, text: typeof message.text === 'string' ? message.text : '', isHis } }
  } catch {
    // No record, no tool or an unreadable answer: not proven to be him, and not proven absent.
    return { ok: false, reason: 'read' }
  }
}
