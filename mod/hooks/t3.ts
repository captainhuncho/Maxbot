import type { EngineInterface } from 'claude-code'

// ---------------------------------------------------------------------------
// Did Maxwell type this in T3 Code?
//
// T3 Code starts Claude through the Agent SDK, so everything it sends arrives
// with the origin 'sdk': Maxwell's typing, its own pull request updates, and
// messages other agents send to the thread. The origin alone therefore proves
// nothing. T3 keeps its own record of who wrote each message, and that is what
// is read here (read-only). Anything unexpected answers false.
// ---------------------------------------------------------------------------

const SQLITE = '/usr/bin/sqlite3'
const STATE_DB = '.t3/userdata/statev2.sqlite'
const TIMEOUT_MS = 5000
// A thread id goes into the query text, so only these characters are allowed.
const THREAD_ID = /^[\w:.-]{1,200}$/
// Where a person types in T3: its app or web page, and its phone app. An agent's
// message is 'mcp' or 'server'; imported history is 'server' too, even when marked as the user's.
const TYPED_IN = new Set(['web', 'mobile'])

/**
 * True only when the newest incoming message of this T3 thread was written by
 * the user in T3's own app and `accept` agrees with its text. The newest one,
 * so an older message of his never stands in for what an agent sent after it.
 */
export async function isTypedInT3($: EngineInterface, accept: (text: string) => boolean): Promise<boolean> {
  try {
    const thread = await $.env.get('T3CODE_THREAD_ID')
    const home = await $.env.get('HOME')
    if (!home || !thread || !THREAD_ID.test(thread)) return false
    const query =
      'SELECT payload_json FROM orchestration_v2_projection_messages ' +
      `WHERE thread_id = '${thread}' AND role = 'user' ORDER BY created_at DESC, rowid DESC LIMIT 1`
    const { exitCode, stdout } = await $.process.run([SQLITE, '-readonly', '-init', '/dev/null', `${home}/${STATE_DB}`, query], {
      timeoutMs: TIMEOUT_MS,
    })
    if (exitCode !== 0) return false
    const message = JSON.parse(stdout) as { createdBy?: unknown; creationSource?: unknown; text?: unknown }
    return (
      message.createdBy === 'user' &&
      typeof message.creationSource === 'string' &&
      TYPED_IN.has(message.creationSource) &&
      typeof message.text === 'string' &&
      accept(message.text)
    )
  } catch {
    // No record, no tool or an unreadable answer: not proven to be him, so no.
    return false
  }
}
