# Release: the team answers the GateGuard question (PR #22)

- **Date:** 2026-11-13
- **PR:** https://github.com/captainhuncho/Maxbot/pull/22 (`team/gateguard-line` into `main`), merge commit `00b62c8`, merged 2026-11-13 21:39 UTC
- **Commit:** `06908b6`
- **Previous `main`:** `1b73823` (rollback target: a revert PR of `00b62c8`)
- **Also in this release, evidence only:** PR #21, merge commit `1b73823` (the release note for PR #20); nothing deployed.

## What went out

Maxwell's GateGuard hook stops the first shell command of a session and asks for facts. In a live check Frank
treated that as a refusal and stopped. Every agent's prompt, Ted's included, and every helper's task now say: a
Fact-Forcing Gate message is a question, so state the facts and retry once; a message starting with `Blocked:` is a
refusal, never retried or worked around. GateGuard itself is unchanged.

## Access changes

None. Prompt text only.

## Checks

| Check | Result |
|---|---|
| `claude plugin test mod` on `team/gateguard-line` (local) | Passed: 30 pass, 0 fail (1 new test) |
| `claude plugin validate mod` (local) | Passed with warnings (no LICENSE, no marketplace line) |
| CI on PR #22 at `06908b6`: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| CI on `main` at `1b73823` (before the merge) | Passed |
| CI on `main` at `00b62c8` | Running when this note was written |
| `npm audit --omit=dev` | Not run: `service/` is unchanged and `mod/` has no dependencies |

## Live checks in a real Claude session

Two headless runs (`claude -p`, Sonnet, the mod loaded with `--plugin-dir`, an empty scratch folder). These are the
first live checks of the lessons, skills and helpers releases (PRs #17, #18 and #20) as well.

| Check | Run | Result |
|---|---|---|
| The mod loads: 3 tools, 12 agent types, the Ted, My team and Scheduled jobs panes, the status line | `main` at `1b73823` | Passed |
| A lesson proposed in a turn Maxwell did not type | `main` at `1b73823` | Refused in code |
| Frank's shell write (`touch`) | both | Refused in code |
| Frank starts a helper with the Agent tool | both | Worked |
| The helper's shell write and its Write tool call | both | Refused in code |
| Frank's skills reach his prompt | `main` at `1b73823` | Passed |
| Frank's first `ls`: GateGuard asks, he states the facts and retries once | branch at `06908b6` | Passed; before this change he stopped |
| The helper's `ls` | branch at `06908b6` | Passed |
| Files left behind by either run | both | None |

## Live versus unfinished

- **On `main`:** the GateGuard line in every agent's prompt and every helper's task, and its test.
- **Known limits:** the line is advice in the prompt, not code; an agent can still stop at the gate.
- **Not checked live:** the Approve and Reject buttons in the My team pane (they need the real pane), the cap of 5 helpers, and the helpers of Sam, Jessy, Ama and Popo. Tests cover them.
- **Side effect of the live runs:** test lines in the team action log.
- **Not affected:** `service/` (the always-on Ted) is unchanged, so nothing was redeployed.
