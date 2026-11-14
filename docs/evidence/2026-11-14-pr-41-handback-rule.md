# Release: specialists must hand their report back through SubagentHandback (PR #41)

- **Date:** 2026-11-14
- **PR:** https://github.com/captainhuncho/Maxbot/pull/41 (`pho/team-pane-handback` into `main`), merge commit `d2bd7b3`, merged 2026-11-14 20:04 UTC by Maxwell, by hand
- **Previous `main`:** `5159c8e` (rollback target: a revert PR of `d2bd7b3`)
- **Also since the last note:** PR #40 (release note for PR #37, docs only), merge commit `5159c8e`

## What was wrong

A specialist that ended its run by writing its report as plain text delivered nothing to Ted. The run looked finished, and the report never arrived. Nothing told the specialist that only the `SubagentHandback` tool carries a report to Ted.

## What went out

- `mod/hooks/register.tsx`: a `HANDBACK_RULE` is added to every specialist's prompt. It says the report reaches Ted only through `SubagentHandback`, that every run ends by calling it with the whole report, that text written without it is not delivered, and that a refused call must be said so in the final text. Ted's persona gets a matching rule: when a specialist ends without a report, ask that agent once more to hand it back; if it still does not arrive, tell Maxwell which agent, which task, and that no report came.
- `mod/tests/handback.test.tsx`: 1 new test file, 34 lines.

## Access changes

None. No guard, allow-list or tool list changed. No new packages. Prompt text only.

## Security review

Popo reviewed it before merge: safe to merge, nothing widened. One optional P3 note was left for a later PR. Details are kept out of this public note on purpose.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` in a clean checkout at `d2bd7b3` | Passed: 59 pass, 0 fail |
| `claude plugin validate mod` in the same checkout | Passed, with the standing warning (no plugin icon) |
| CI on `main` at `d2bd7b3` (run 43635490293) | **Failed**: `mod (validate, test)` failed on one test, "merge detection stays fast on very long input" (took 2345 ms, limit 2000 ms). `service (typecheck, lint, test)` passed. The same test passed locally in the same commit, so this looks like a slow CI runner and not a result of this change, but it was not re-run and is not proven |
| Live, a long run where a specialist hands back its report | Not done yet |
| Type-check of the mod | Not run: no TypeScript compiler in the repo |

## Where it runs

The mod is read from the `main` checkout on Maxwell's Mac. Only sessions opened after 20:04 UTC get the rule. A session opened earlier keeps the old prompts until it is restarted.

## Not finished

- It lowers the chance of a missed report. It is not a guarantee: a specialist can still ignore the rule or end without calling the tool.
- Not yet proven on a long live run.
- The automatic "no report" alert is a separate PR, still in progress, and is not part of this release.
- CI on `main` is red on one timing test (see Checks). It needs a decision: re-run the job, or loosen or fix the test on its own branch.
- One optional P3 note from the security review is left for a later PR.
