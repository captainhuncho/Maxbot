# Release: five new team members (PR #15)

- **Date:** 2026-11-13
- **PR:** https://github.com/captainhuncho/Maxbot/pull/15 (`team/five-new-roles` into `main`)
- **Merge commit:** `6825c3f`, merged 2026-11-13 19:53 UTC by `captainhuncho`
- **Commits:** `835fcde` (the five hires and the read-and-draft guard), `44a0dbe` (rename to Ben, Paul, Sam, Jessy)
- **Previous `main`:** `979ed3f` (rollback target: a revert PR of `6825c3f`)

## What went out

Ben (finance), Mimi (marketing), Paul (customer support), Sam (tester) and Jessy (designer), each with a brief
file, a `TEAM` entry and a row in the My team pane. Ben, Mimi and Paul read and draft only, enforced in code by
`draftGuard` in `mod/hooks/register.tsx`.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` (local, before merge) | Passed: 14 pass, 0 fail |
| `claude plugin validate mod` (local) | Passed with warnings; two type errors in the test files that predate this change |
| CI on the PR: `mod (validate, test)` | Passed |
| CI on the PR: `service (typecheck, lint, test)` | Passed |
| CI on `main` at `6825c3f` | Passed |
| `npm audit --omit=dev` | Not run: `service/` is unchanged and `mod/` has no dependencies |
| Live check in a Claude session (`/team` shows eleven members) | Not done |

## Live versus unfinished

- **On `main`:** the five members, their briefs, the guard and its tests.
- **Not done:** no live check in a real Claude session; no slash commands for the new members.
- **Not affected:** `service/` (the always-on Ted) is unchanged, so nothing was redeployed.
