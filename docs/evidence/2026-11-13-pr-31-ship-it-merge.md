# Release: Ted may merge on Maxwell's typed "ship it" (PR #31)

- **Date:** 2026-11-13
- **PR:** https://github.com/captainhuncho/Maxbot/pull/31 (`team/ship-it-merge` into `main`), merge commit `cb4b5f4`, merged 2026-11-13 23:42 UTC by Maxwell, by hand
- **Previous `main`:** `b8b8821` (rollback target: a revert PR of `cb4b5f4`)
- **Also since the last note:** PR #33 (release note for PR #32, docs only), merge commit `b8b8821`

## What went out

Until now the merge guard refused every `gh pr merge`, from Ted and from every specialist. Maxwell asked for one opening: Ted may merge when Maxwell himself says "ship it".

- `mod/hooks/lessons.ts`: a new value, `ownerTyped`, holds the message Maxwell typed to start the current turn. Any prompt that is not his typing clears it.
- `mod/hooks/register.tsx`: the merge guard steps aside only when all of these hold:
  - the call comes from Ted's own session, not a specialist or a helper;
  - the turn began with Maxwell's own message, from the app or his phone, and that message begins with "ship it";
  - the whole command is `gh pr merge <number> --merge`, optionally with `--repo owner/name` (or `-R`), and nothing else: no chain, pipe, redirect, variable, wrapper or second line;
  - no merge has already run on that "ship it". One "ship it" covers one merge.
- `mod/types/index.d.ts`: `ownerTyped` declared.
- `mod/tests/ship.test.tsx`: 9 new tests.
- `TED.md`, `mod/README.md`: the rule written down.

Still refused in every case: `--admin`, `--auto`, `--squash`, `--rebase`, `--delete-branch`, a merge with no PR number, the GitHub merge tool, a "ship it" from a schedule, notification, plugin, agent or another session, a later turn, and every specialist and helper.

## Access changes

This widens what Ted may do: one merge, in the turn Maxwell starts with "ship it". Nothing changes for any specialist or helper. Every other hard stop (push to `main`, remote branch deletes, `gh secret`, `.env` files) is unchanged, including inside a ship-it turn.

## Security review

- Popo could not report when the review ran (fixed since by PR #32), so the review was done by a second reviewer agent on the first commit, `75ed918`. It found two P2 problems:
  1. Text beside the merge in the same command (a function wrapper, `GH_REPO=`, a chained second command) was not checked.
  2. A prompt that was not Maxwell's typing but carried a turn id left the earlier "ship it" in place.
- Both are fixed in `35505f1`, each with tests. **The fixes were not re-reviewed by a second reviewer.**
- Left as is, Maxwell's call (P3): words after "ship it" still count, so a message such as "ship it, but not yet" would allow the merge.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` on the branch at `35505f1` | Passed: 42 pass, 0 fail (9 new) |
| `claude plugin validate mod` on the branch | Passed, with the standing warnings |
| CI on PR #31 at `35505f1`: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| Trial merge of the branch with `main` after PR #32 landed | Clean; GitHub reported the PR mergeable |
| `claude plugin test mod` in the main checkout at `cb4b5f4` | Passed: 44 pass, 0 fail |
| `claude plugin validate mod` in the main checkout at `cb4b5f4` | Passed, with the standing warnings |
| CI on `main` at `cb4b5f4` | Passed |
| Live, a real merge by Ted on a typed "ship it" | Not done: no PR has been shipped this way yet |
| Second review of the fixes in `35505f1` | Not done |

## Where it runs

The mod is read from the `main` checkout on Maxwell's Mac. New sessions get the rule. A session opened before 23:42 UTC keeps the old guard, which refuses every merge, until it is restarted.

## Not finished

- The rule has only been proven by tests. The first real "ship it" merge by Ted is the live check.
- The fixes for the two P2 findings have had no second review.
- Maxwell's global instructions still list "no merging" in the team's shared Never list; that file is his to change.
