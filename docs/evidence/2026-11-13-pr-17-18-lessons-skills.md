# Release: lessons and skills (PRs #17 and #18)

- **Date:** 2026-11-13
- **PRs:**
  - https://github.com/captainhuncho/Maxbot/pull/17 (`team/lessons` into `main`), merge commit `b940d32`, merged 2026-11-13 21:07 UTC
  - https://github.com/captainhuncho/Maxbot/pull/18 (`team/skills` into `main`), merge commit `1d3be44`, merged 2026-11-13 21:09 UTC
- **Commits:** `f3b2390` and `74a402e` (lessons); `5e3bb73`, `46d0ba5` and `61dfcc1` (skills; `61dfcc1` merges `main` into the branch to resolve a conflict in `mod/hooks/register.tsx`)
- **Previous `main`:** `2105256` (rollback target: revert PRs of `1d3be44`, then `b940d32`)
- **Also in this release, evidence only:** PR #16, merge commit `e90bbbe` (the release note for PR #15); nothing deployed.

## What went out

**Lessons (#17).** When Maxwell corrects how Ted or a specialist should work, Ted proposes a standing lesson. Once
approved, that agent is given its lessons at the start of every run; Ted's own ride in his system prompt. Whether
Maxwell said it is decided in code (`mod/hooks/lessons.ts`), not by Ted:

1. A proposal does nothing until Maxwell presses Approve in the My team pane. Reject drops it.
2. Each proposal shows the sentence of Maxwell's it came from; the quote must match something he typed in that session.
3. A proposal is refused unless the turn began with Maxwell typing. Scheduled runs, notifications, other sessions,
   plugin prompts and specialists cannot propose.

**Skills (#18).** Each agent's prompt and brief carry a shortlist of installed skills for its role
(`mod/hooks/skills.ts`), and a rule to look through the installed list before each task. A skill is a method, never
permission; nobody on the team installs a skill, plugin or connector.

## Access changes

- Fred (`archivist`) and Frank (`scout`): `Skill` added to their fixed tool lists, nothing else.
- Ama: her guard now allows the `Skill` tool. A test proves she can load a skill and still cannot send mail or use the shell.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` on `team/lessons` (local) | Passed: 21 pass, 0 fail |
| `claude plugin test mod` on `team/skills` after merging `main` (local) | Passed: 25 pass, 0 fail |
| `claude plugin validate mod` (local, both branches) | Passed with warnings (no LICENSE, no marketplace line); no type errors |
| CI on PR #17: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| CI on PR #18 at `61dfcc1`: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| CI on `main` at `b940d32` | Passed |
| CI on `main` at `1d3be44` | Passed |
| `npm audit --omit=dev` | Not run: `service/` is unchanged and `mod/` has no dependencies |
| Skill names exist | 50 user skills found on disk; plugin skills (names with a colon) taken from the installed list, not checked on disk |
| Live check in a Claude session | Not done |

## Live versus unfinished

- **On `main`:** the lessons tool, the Approve and Reject cards in the My team pane, the skills shortlists, the briefs' Skills sections, and their tests.
- **Known limits:** text Maxwell pastes into the prompt counts as typed for the quote check; removing a lesson is still done by Ted on Maxwell's word, with no click.
- **Not done:** no live check in a real Claude session; helpers started by Sam or Jessy are not proven to inherit their limits; no cap on how many helpers one run may start.
- **Not affected:** `service/` (the always-on Ted) is unchanged and does not read lessons or skills, so nothing was redeployed.
