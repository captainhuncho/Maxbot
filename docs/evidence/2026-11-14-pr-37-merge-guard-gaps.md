# Release: tighter "ship it" rule and wider hard stops (PR #37)

- **Date:** 2026-11-14
- **PR:** https://github.com/captainhuncho/Maxbot/pull/37 (`pho/merge-guard-gaps` into `main`), merge commit `ebb279d`, merged 2026-11-14 00:45 UTC by Maxwell, by hand
- **Previous `main`:** `0865385` (rollback target: a revert PR of `ebb279d`)
- **Also since the last note:** PR #39 (release note for PR #35, docs only), merge commit `0865385`

## Why

PR #31 let Ted merge a PR in the turn Maxwell starts with "ship it". It went live with gaps a security review had found and that were still open. This release closes the ones a text check can close, and says plainly what it cannot.

## What went out

Two commits, `198a0a2` and `85d71f6`. Everything here tightens; nothing is looser than before.

- **"ship it" must be the whole message.** Allowed: `ship it`, `ship it!`, `ship it 31`, `ship it #31`, `ship it pr 31`. Any other words, or a question mark, mean it is not a ship-it.
- **A named PR is the only PR.** If Maxwell names a number, the merge must be that number.
- **One "ship it", one merge**, also when two calls arrive at the same moment: the words are claimed in a single step.
- **The allowance ends with the turn.** When Ted's turn ends, an unused "ship it" is gone.
- **Merge detection reads the words of a command**, not one spelling of it, and no longer slows down on very long input.
- **The hard stops cover more than the shell tool.** The same checks run on the terminal tool, the code-running tools and any tool given a command, code or script. Merge and auto-merge connector tools are refused under any name. A script file handed to the code-running tool is checked when it can be read.
- `TED.md`, `mod/README.md` and Ted's brief describe the rule as it now is.

## Access changes

None wider. The one exception from PR #31 is narrower: fewer messages count as "ship it", and it covers one named PR, one merge, one turn.

## The limit, stated plainly

The guard checks the text of commands. It lowers accidents; it is not a guarantee. An AI that is determined, or misled by text it reads, can still reach a blocked action in ways a text check cannot see. The guarantee has to sit outside the AI: a GitHub ruleset on `main` (pull request required, checks required, no admin bypass) and a sign-in for agent sessions that cannot merge. Both are Maxwell's to set up and neither exists yet.

## Security review

Two passes by a second reviewer, on the strongest review model available to the session. Popo could not report in that session (opened before PR #32).

- **Pass 1, on `198a0a2`: not yet.** Several real spellings of a merge were missed; two merges could pass on one "ship it"; tool lists were exact names; a question counted as approval. Fixed in `85d71f6`, each with a test.
- **Pass 2, on `85d71f6`: safe to merge as a strict tightening.** Nothing looser than `main`; merges cleanly; every finding from pass 1 fixed or partly fixed. It found follow-ups, listed under "Not finished". The reviewer ran no real merge.

Details of the findings are kept out of this public note on purpose.

## Checks

| Check | Result |
|---|---|
| New tests failed before each fix | Yes, both rounds (the long-input test hung on the old code until stopped) |
| `claude plugin test mod` on the branch at `85d71f6` | Passed: 57 pass, 0 fail |
| `claude plugin validate mod` on the branch | Passed, with the standing warnings |
| Trial merge with `main` at `0865385` | Clean |
| `claude plugin test mod` in the main checkout at `ebb279d` | Passed: 58 pass, 0 fail |
| `claude plugin validate mod` in the main checkout at `ebb279d` | Passed, with the standing warnings |
| CI on `main` at `ebb279d` | Passed |
| Live, new headless session on `main` at `ebb279d`: an ordinary read (`gh pr view 38 --json mergeable`) | Passed: not refused |
| Live, same session: a merge of a PR that does not exist, asked for without "ship it" | Not exercised: Ted declined to try it, as his brief says, so the guard itself was not reached |
| Live, a real merge by Ted on a typed "ship it" | Not done yet |
| Type-check of the mod | Not run: no TypeScript compiler in the repo |

## Where it runs

The mod is read from the `main` checkout on Maxwell's Mac. New sessions get the rule. A session opened before 00:45 UTC keeps the guard it loaded at start until it is restarted.

## Not finished

- The single-step claim, the turn-end clear and the script-file check are proven in the test engine only.
- Follow-ups from review pass 2, for the next guard release: commands that only become a merge after the shell expands them; a script file the guard cannot read is let through; some tool and input names are still missed; the `gh` settings file is not protected.
- Frank's, Fred's and Popo's read-only shell limits still apply to the shell tool only.
- A harmless command that mentions a merge in its text can now be refused. Known and accepted.
- The control outside the AI (ruleset, sign-in) is not set up.
- PR #38 (read-only shell guard) is open and not part of this release.
