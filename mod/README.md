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
- **Lessons** (`lessons` tool): how the team improves. Tell Ted how an agent should work from now on ("Ben, ignore Vercel receipts") and he records it; that agent is given its lessons at the start of every run, and Ted's own go in his system prompt. Only Ted can add or remove a lesson, and only on your word; a specialist's attempt is refused in code. Up to 20 per member, one short sentence each, kept across sessions and shown under the member in the My team pane. A lesson is advice in the prompt: it cannot loosen the hard stops or any guard.
- **Board tool** the model uses to add and update tasks; tasks persist across sessions.
- **Team**: specialists registered as agent types (`chief-of-staff:researcher`, `chief-of-staff:writer`, `chief-of-staff:pho`, the builder, see `PHO.md`; `chief-of-staff:ama`, the inbox coordinator, see `AMA.md`; `chief-of-staff:archivist`, Fred the archivist, see `FRED.md`; `chief-of-staff:scout`, Frank the operations scout, see `FRANK.md`; `chief-of-staff:popo`, Popo, safety and security, see `POPO.md`; `chief-of-staff:finance`, Ben, see `BEN.md`; `chief-of-staff:marketing`, Mimi, see `MIMI.md`; `chief-of-staff:support`, Paul, see `PAUL.md`; `chief-of-staff:tester`, Sam, see `SAM.md`; `chief-of-staff:designer`, Jessy, see `JESSY.md`). Hire a new one by adding an entry to `TEAM` in `hooks/register.tsx`.

Gmail and Google Calendar connectors are used when connected. It drafts; you approve anything that leaves your hands.

**Hard stops** apply to the chief and every specialist: Bash `git push` to main, `gh pr merge`, remote branch deletes, `gh secret`, and reading or editing `.env` files are refused, as is the GitHub merge tool. Ama's runs are held tighter: only tools that read or save drafts (`search_*`, `list_*`, `get_*`, `create_draft`, ...) run; anything that sends, changes the calendar, deletes, labels or touches settings, sign-ins or payments is refused. Popo's runs, and any agent Popo starts, have no edit or write tools, a read-only shell (Frank's blocks) and only connector tools that read. Ben's, Mimi's and Paul's runs have no shell, edit, write or sub-agent tools, and only connector tools that read or save a draft: paying, refunding, posting, scheduling and sending are refused. Sam has no edit or write tools; Jessy has no edit, write or shell tools.
