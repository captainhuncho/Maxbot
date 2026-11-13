# Release: /lesson, approve or reject a lesson by typing (PR #27)

- **Date:** 2026-11-13
- **PR:** https://github.com/captainhuncho/Maxbot/pull/27 (`team/lesson-command` into `main`), merge commit `8976e3c`, merged 2026-11-13 22:42 UTC
- **Previous `main`:** `0dd902b` (rollback target: a revert PR of `8976e3c`)
- **Also in this release, evidence only:** PR #26, merge commit `a6d5997` (one corrected line in the note for PRs #14 and #11: `service/` is not deployed on Render); nothing deployed.

## What went out

- `/lesson` lists the lessons waiting for Maxwell, each with the words of his it came from.
- `/lesson approve <who> <number>` and `/lesson reject <who> <number>` do what the Approve and Reject buttons in the My team pane do, through the same code. With exactly one lesson waiting, the name and number can be left out.
- Files: `mod/hooks/lessons.ts`, `mod/tests/lessons.test.tsx`, and one line each in `README.md`, `TED.md` and `mod/README.md`.

## Access changes

One new way to approve or reject a lesson. It decides only when the command's origin is Maxwell's own Enter (`composer`) or Remote Control (`bridge`), the rule that already gates proposals. From a plugin, the SDK, a schedule, a notification, another session or an unclassified source it is refused and changes nothing. No tool can approve, and agents cannot call it.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` on the branch at `8386f60` | Passed: 33 pass, 0 fail (3 new tests) |
| `claude plugin validate mod` | Passed, with the standing README and marketplace warnings |
| CI on PR #27 at `8386f60`: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| CI on PR #26 at `286e352`: same two jobs | Passed |
| CI on `main` at `8976e3c` | Cancelled: the next merge landed seconds later and replaced the run |
| CI on `main` at `a6d5997` (holds both changes) | Queued when this note was written; not read again |
| `claude plugin test mod` in the main checkout at `a6d5997` | Passed: 33 pass, 0 fail |

## Where it runs

The mod is installed at user level on Maxwell's Mac from this repo's main checkout (`chief-of-staff@owner-mods`, read from the folder, not copied), so `/lesson` exists in every Claude session started after the checkout moved to `a6d5997`.

## Live versus unfinished

- **On `main` and in new sessions:** the `/lesson` command.
- **Not checked live:** `/lesson` typed in a real session (terminal or desktop app). If the app stamps a typed command with an origin other than `composer` or `bridge`, the command refuses and the buttons still work.
- **Not deployed:** `service/` (the always-on Ted) is not running anywhere; see the note for PRs #14 and #11.
