# Release: brief at 06:42 and wrap at 17:43 by default (PR #42)

- **Date:** 2026-11-14
- **PR:** https://github.com/captainhuncho/Maxbot/pull/42 (`pho/brief-wrap-schedule` into `main`), merge commit `1f66b3b`, merged 2026-11-14 20:05 UTC on Maxwell's "ship it 42"
- **Previous `main`:** `d2bd7b3` (rollback target: a revert PR of `1f66b3b`)
- **Also in this merge range:** PR #41 (specialist reports reach Ted through `SubagentHandback`), merge commit `d2bd7b3`. Its own note is separate.

## Why

The Ted pane showed the morning brief at 06:42 and the evening wrap at 17:43. The service defaults were still 07:00 and 18:00. This release makes the repo defaults match the pane.

## What went out

- `service/src/schedule.ts` (new): holds the two defaults, `42 6 * * *` for the brief (daily) and `43 17 * * 1-5` for the wrap (weekdays). `MORNING_BRIEF_CRON` and `EVENING_WRAP_CRON` still override them.
- `service/src/index.ts`: imports the two values instead of repeating the cron strings.
- `service/test/schedule.test.ts` (new): pins both defaults.
- `service/.env.example`, `service/README.md`, `README.md`, `TED.md`, `POPO.md`, `FRED.md`, `FRANK.md`: now say 06:42 and 17:43.

## Access changes

None. No guard, allow-list, tool or package changed.

## Checks

| Check | Result |
|---|---|
| CI on PR #42 before merge: `service (typecheck, lint, test)`, `mod (validate, test)` | Passed, both jobs |
| `npm run typecheck` in `service/` at `1f66b3b` | Passed |
| `npm run lint` in `service/` at `1f66b3b` | Passed, no findings |
| `npm test` in `service/` at `1f66b3b` | Passed: 3 pass, 0 fail (includes the new schedule test) |
| `npm audit --omit=dev` in `service/` at `1f66b3b` | 2 moderate findings: `uuid` advisory reached through `node-cron`. Known, tracked separately, not touched here |
| CI on `main` at `1f66b3b` | Passed: both jobs (`gh run list --branch main`) |
| CI on `main` at `d2bd7b3` (the commit before this one) | Failed on one wall-clock timing test in `mod/tests/ship.test.tsx`: "merge detection stays fast on very long input", 2190 ms against a 2000 ms limit. Not caused by this change. A fix is in progress on its own branch |

## What is live and what is not

- **Changed:** the defaults in the repo.
- **Not verified:** whether the running service uses them. A host value for `MORNING_BRIEF_CRON` or `EVENING_WRAP_CRON` overrides the default, and those values are the owner's to check. Whether the service was redeployed from `1f66b3b` was not checked.

## Not finished

- The pane says "Daily 17:43" for the wrap, while the service runs it on weekdays only.
- The pane says hourly 08:00 to 21:00, while the service runs `0 9-20 * * *`.
- Quiet hours end at 07:00, so the 06:42 brief falls inside them.
- `main` is red at `d2bd7b3` until the timing-test fix lands; `1f66b3b` itself is green.
