# PR 74 — a "ship it" typed in T3 Code counts

**Released** 2026-12-30 16:19:31 UTC
**Commit on `main`** `7d3ed7a11a5258fbd56662ad00240090ca9c0008`
**Parents** `977abcfe0a4ba796d9abb1db044468175634269f` (previous `main`) + `f832fae71f39c1c11e346c850d645f9652b95494` (branch head)
**Branch** `fix/ship-it-from-t3`
**Authorised by** Maxwell, "ship it 74", typed in the IMSS Records session
**Way back** `977abcfe0a4ba796d9abb1db044468175634269f`

## What changed

Before this, a "ship it" counted only when Maxwell typed it at the Claude Code prompt
or through Remote Control. Typed in T3 Code it arrives as an `sdk` prompt, which the
guard refused. This release reads T3's own record to establish that he typed it there,
and lets that count.

Files changed against the previous `main`: `SECURITY.md`, `TED.md`, `mod/README.md`,
`mod/hooks/lessons.ts`, `mod/hooks/t3.ts`, `mod/tests/ship.test.tsx`,
`mod/types/index.d.ts`. `mod/hooks/register.tsx` was byte-identical to `main` at every
head of the branch, so the guard's own command checks are unchanged.

`service/package.json` appeared in the branch diff showing `twilio` going from `^6.4.1`
to `^6.3.0`. No commit on the branch touched that file; the branch was simply behind
`main` by the bump released as PR 57. `main` carries `^6.4.1` after this release, checked
against GitHub.

## How the record is read

- A read-only SQLite query against T3's own database, `mode=ro` first so rows still in
  the write-ahead log are seen, and the `immutable=1` snapshot only as a fallback and
  only while no write-ahead log waits — re-checked after the query as well as before.
- A failed read is visible, not silent: nothing from T3 counts for the rest of that
  session, and the session says so once.
- Only rows T3 marks as typed on the web or mobile client count. Rows written by the
  server, by MCP or by a provider never do.
- The thread id is validated before it reaches the query, and a value holding `|` or a
  line break is refused.

## The defect that nine rounds of review did not find

Maxwell's own query against T3's database settled it: T3 writes the user's message the
instant it is sent, **before** the run starts — identical `created_at` and `requested_at`,
with the start between 135 ms and 1.66 s later. The session's watermark was therefore
already at or past the message in hand, so **the first "ship it" of every session was
silently refused**. The feature did not work on its main path. Four review rounds had
passed over it.

Fixed by letting the newest run row of the thread name one exception to the watermark.

## What is open, and documented

**The named exception admits a row sitting exactly at the watermark.** Proved real by a
test that passes today, and proved unclosable by timestamp: the watermark is the newest
pre-session message's own stamp, and the session's own first message ties with it too, so
tightening the comparison fails four of the feature's own tests. The admissible tie and
the dangerous tie are the same shape. Closed in its real scenario by spent message ids
persisting across sessions: yesterday's row is refused by id whatever its stamps say.
The remaining path needs a previous session's unused "ship it" plus a restart or relay
carrying identical words.

**Two sessions writing at the same instant can lose a spent id.** The plugin store has no
compare-and-set and no merge. The write re-reads the store immediately before writing and
unions, which narrows the window from a whole session to one call. It cannot be closed in
that shape; an append-only key per id would, and was not built.

**A restart continuation re-running an earlier prompt** closes where T3 re-sends against
the original row, and where it records the replay as the app's own message. What is not
settled is whether T3 ever writes a new row marked as typed for a continuation. Settling
it needs T3's write order, which was not pursued.

**Two concurrent runs in one thread** cross-attribute and refuse in silence. Bounded, and
in the safe direction: one merge for two "ship it"s, never two for one.

## Checks

| Check | Result |
|---|---|
| `claude plugin validate mod` | passed, with the same pre-existing warnings |
| `claude plugin test mod` | 151 pass, 0 fail |
| `service` typecheck | clean |
| `service` lint | clean |
| `service` tests | 79 pass, 2 skipped |
| `npm audit --omit=dev` (service) | 1 moderate (axios, pre-existing), no high or critical |
| CI `mod (validate, test)` | pass |
| CI `service (typecheck, lint, test)` | pass |
| Conflicts | none, MERGEABLE |

## Not done, and not verified

- **Not in effect until the plugin reloads.** The running mod is the previous `main`, so
  a "ship it" typed in T3 Code is still refused until then.
- **Never proven end to end.** Nine rounds of review and no run where Maxwell typed
  "ship it" in T3 Code and a merge followed. That needs the reload first.
- **The registration's own failure handler is untested.** No throw could be staged that
  reaches it once the store write was caught; the test was deleted rather than left
  vacuous. If that handler's own writes throw, the hook is absent and stale state stands.
- **The last security review was still running when this released.** It reviewed the
  released head and its findings become follow-up work, not pre-release blockers.
- Three facts about T3's own behaviour stay unverified by design: whether the run row is
  inserted at request time or at start, whether `created_at` is ever rewritten, and
  whether a continuation writes a new typed row.

## Established along the way

From Maxwell's own queries against T3's database, 631 runs:

- `created_at` is millisecond-precision ISO, 24 characters, with the heaviest fractional
  value holding 4 rows out of hundreds. The tie above is structural, not a rounding
  accident.
- Every run names a message that has a row. No orphan prompts.
- No run lacks a start time, which rules out rows sitting unstamped but does not
  separate insertion at request time from insertion at start.
