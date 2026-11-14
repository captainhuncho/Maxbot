# Release: each team member has its own default model (PR #35)

- **Date:** 2026-11-14
- **PR:** https://github.com/captainhuncho/Maxbot/pull/35 (`pho/member-models` into `main`), merge commit `ea63840`, merged 2026-11-14 00:23 UTC by Maxwell, by hand
- **Previous `main`:** `2b201d7` (rollback target: a revert PR of `ea63840`)
- **Also since the last note:** PR #34 (release note for PR #31, docs only), merge commit `2b201d7`

## What was wrong

Every specialist ran on the model of the session Ted was in, because the team list set no model. With Ted on the strongest model, a routine scan cost the same as a hard build.

## What went out

- `mod/hooks/register.tsx`: a `MODELS` table gives each member a default, passed when the agent is registered. Ted's brief now says he can name another model on one delegation, to raise it for a hard task or lower it for a routine one, and that a model Maxwell names for a task is the one used.
- `mod/tests/models.test.tsx`: 1 new test. Every member is registered with a model, it matches the table, and none inherits Ted's.
- `TED.md`, `mod/README.md`: one line each.

| Member | Default |
|---|---|
| Pho (builder), Popo (safety and security) | `opus` |
| Jessy, Sam, Ama, Ben, Mimi, Paul, writer, researcher | `sonnet` |
| Frank (ops scout), Fred (archivist) | `haiku` |

To change one, edit its line in `MODELS`.

## Access changes

None. No guard, allow-list or tool changed. No new packages.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` on the branch at `8f79fcc` | Passed: 45 pass, 0 fail (the new test failed before the change) |
| `claude plugin validate mod` on the branch | Passed, with the standing warnings |
| CI on PR #35: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| `claude plugin test mod` in the main checkout at `ea63840` | Passed: 45 pass, 0 fail |
| `claude plugin validate mod` in the main checkout at `ea63840` | Passed, with the standing warnings |
| CI on `main` at `ea63840` | Passed |
| Live, new headless session on `main` at `ea63840`: Ted delegated once to Frank and once to Pho with no model named | Passed: the session's own record shows Frank's reply came from the haiku model and Pho's from the opus model, while Ted stayed on his own. Both reports arrived |
| Type-check of the mod | Not run: no TypeScript compiler in the repo |
| Security review by Popo | Not done: the session that built this was opened before PR #32 and Popo could not report in it. Ted read the diff: no guard or access change |

## Where it runs

The mod is read from the `main` checkout on Maxwell's Mac. New sessions get the defaults. A session opened before 00:23 UTC keeps every specialist on its own model until it is restarted.

## Not finished

- Only Frank and Pho were checked live. The other ten members are covered by the test of what is registered.
- Whether `sonnet` is enough for each of the eight members on it has not been judged from real work yet; Maxwell or Ted raises a default when a member's reports fall short.
- PR #37 (tighter merge guard) and PR #38 (read-only shell guard) are open drafts and not part of this release.
