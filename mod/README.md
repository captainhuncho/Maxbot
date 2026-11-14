# Chief of staff

The first member of an AI team. It runs as your main Claude session and keeps a shared task board that future specialist agents plug into.

- **My team pane** (`/team`): every agent like a chat list, with an avatar, a green dot while working, when they were last active and a one-line preview of their latest report. Tap one for their open tasks, recent actions and a **Talk to** button that starts a message to them through Ted.
- **Scheduled jobs pane** (`/jobs`): Ted's 06:42 brief, 17:43 wrap and hourly watch, with **Run now** for the brief and wrap.
- **Board pane** (`/ted`): what needs you, what the team is on, what got done. Tick a task to close it.
- **`/ted-brief`**: morning brief from calendar, email and the board.
- **`/ted-git`**: what git is doing across all your projects (commits, open PRs, CI on main).
- **`/ted-triage`**: Ted has Ama sort your inbox and calendar into urgent, waiting on you, waiting on others and FYI, with replies drafted (never sent); you say yes per item.
- **`/ted-wrap`**: end-of-day wrap.
- **`/fred-audit`**: Fred, the archivist, audits backups, docs and stale work across projects (read-only) and Ted reports the gaps.
- **`/frank-scan`**: Frank, the operations scout, checks GitHub, live sites, watcher and digest facts and server health (read-only; his shell blocks anything that changes state) and Ted reports findings worst first.
- **`/popo-check`**: Popo, safety and security, reviews open PRs, scans for leaked secrets and vulnerable dependencies, checks GitHub hygiene and audits the team's action log (read-only; every finding goes to Ted, who brings it to you).
- **Action log** (`team_log` tool): every tool call Ted and the specialists make, with keys masked and blocked attempts marked; Popo audits it.
- **Lessons** (`lessons` tool): how the team improves. Tell Ted how an agent should work from now on ("Ben, ignore Vercel receipts") and he proposes it. The proposal appears at the top of the My team pane with the sentence of yours it came from, and does nothing until you press **Approve** (Reject drops it). Once approved, that agent is given its lessons at the start of every run, and Ted's own go in his system prompt. Three checks are in code, not in Ted's judgment: only your click makes a lesson; the quote must match something you typed in that session; and a proposal is refused unless the turn began with you typing, so scheduled runs, notifications, other sessions and specialists cannot make one. Up to 20 per member, one short sentence each, kept across sessions and shown under the member in the My team pane. A lesson is advice in the prompt: it cannot loosen the hard stops or any guard. You can also type it: `/lesson` lists what is waiting, `/lesson approve <who> <number>` and `/lesson reject <who> <number>` decide it (with one waiting, the name and number can be left out). The command counts only when you type it yourself; from a schedule, a notification, another session, a plugin or an agent it is refused.
- **Board tool** the model uses to add and update tasks; tasks persist across sessions.
- **Team**: specialists registered as agent types (`chief-of-staff:researcher`, `chief-of-staff:writer`, `chief-of-staff:pho`, the builder, see `PHO.md`; `chief-of-staff:ama`, the inbox coordinator, see `AMA.md`; `chief-of-staff:archivist`, Fred the archivist, see `FRED.md`; `chief-of-staff:scout`, Frank the operations scout, see `FRANK.md`; `chief-of-staff:popo`, Popo, safety and security, see `POPO.md`; `chief-of-staff:finance`, Ben, see `BEN.md`; `chief-of-staff:marketing`, Mimi, see `MIMI.md`; `chief-of-staff:support`, Paul, see `PAUL.md`; `chief-of-staff:tester`, Sam, see `SAM.md`; `chief-of-staff:designer`, Jessy, see `JESSY.md`). Hire a new one by adding an entry to `TEAM` in `hooks/register.tsx`.
- **Skills**: every agent is equipped with the installed skills that fit its role (`hooks/skills.ts`, and the Skills section of each brief). Before a task it also checks the full installed list, so a newly installed skill is picked up. A skill is a method, never permission: the hard stops and each agent's guards still win, and nobody on the team installs a skill, plugin or connector; that stays yours.

Gmail and Google Calendar connectors are used when connected. It drafts; you approve anything that leaves your hands.

**Hard stops** apply to the chief and every specialist: `git push` to main, merging a PR (`gh pr merge` in any form, including the API's merge endpoint), remote branch deletes, `gh secret`, and reading or editing `.env` files are refused, as are the GitHub merge tool and the PR auto-merge tool. The same command checks run on Bash and on the other tools that run commands or code (the terminal tool and context-mode's execute and batch tools). One exception, for Ted alone and in Bash only: in a turn Maxwell started by typing "ship it" as his whole message, optionally followed by one PR (`31`, `#31`, `pr 31` or `pr #31`), Ted may run a plain `gh pr merge <number> --merge` (optionally `--repo owner/name` after the number). If he named a PR, the number must match. The merge must be the whole command (nothing chained or piped with it), one "ship it" covers one merge, and it ends when that turn ends. Any other words in his message, any other flag (`--admin`, `--auto`, `--squash`, `--rebase`, `--delete-branch`), a merge without a PR number, a "ship it" that did not come from Maxwell's own typing, a later turn, and every specialist and helper are still refused. Ama's runs are held tighter: only tools that read or save drafts (`search_*`, `list_*`, `get_*`, `create_draft`, ...) run; anything that sends, changes the calendar, deletes, labels or touches settings, sign-ins or payments is refused. Popo's runs, and any agent Popo starts, have no edit or write tools, a read-only shell (Frank's blocks) and only connector tools that read. Fred's and Frank's runs, and the helpers they start, are held the same way.

**GateGuard.** Maxwell's GateGuard hook stops the first shell command of a session and asks for facts. Every agent's prompt, Ted's included, says to state the facts and retry once, and never to retry a `Blocked:` refusal. GateGuard itself is not changed.

**Helpers** are never freer than the agent that started them: a helper joins its parent's guard, is denied every tool its parent's line is denied (so a helper started by Sam cannot edit and one started by Jessy has no shell, whatever agent type it is), and one specialist run may start at most 5, helpers of helpers included. Ama, Ben, Mimi and Paul cannot start helpers. Ted's own delegations are not counted. Ben's, Mimi's and Paul's runs have no shell, edit, write or sub-agent tools, and only connector tools that read or save a draft: paying, refunding, posting, scheduling and sending are refused. Sam has no edit or write tools; Jessy has no edit, write or shell tools.

## Install

The repo root is a plugin marketplace (`.claude-plugin/marketplace.json`) that lists this folder. To have Ted in every Claude session on this Mac, add the checkout as a marketplace once and install from it:

```bash
claude plugin marketplace add "/Users/maxwelladjavon/APP PROJECT/Maxbot"
claude plugin install chief-of-staff@maxbot --scope user
```

The mod is read from the checkout, so new sessions run whatever that folder holds: keep it on `main`. A link to this folder from another marketplace does not work; Claude refuses a plugin whose files resolve outside its marketplace folder. From GitHub instead: `/plugin install chief-of-staff --marketplace captainhuncho/Maxbot`.
