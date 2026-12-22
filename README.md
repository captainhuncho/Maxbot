# Maxbot: Ted and the team

**Bring the team into any project:** `python3 portable/install.py /path/to/project` installs Ted as a skill and the 14 specialists as Claude Code and Codex subagents ([details](portable/README.md#install-into-any-project)). [Portable Team v1](portable/README.md) also includes a starter prompt, provider-neutral roles, working methods and T3/generic host adapters. It requires no separate dashboard. The integrations below remain available independently.

Maxwell's AI team, led by **Ted**, the chief of staff. Maxbot is only the name of this repo: the team goes by its members' names (Ted, Pho, Ama, Fred, Frank, Popo), never "Maxbot".

- **Ted**, chief of staff: [TED.md](TED.md)
- **Pho**, builder: investigates bugs, prepares changes on its own branch, runs tests, drafts PRs. Never merges. [PHO.md](PHO.md)
- **Ama**, inbox coordinator: triages Gmail and the calendar, flags urgent and waiting items, drafts replies and invitations for Ted. Never sends. [AMA.md](AMA.md)
- **Fred**, archivist: audits backups, docs and stale work across all projects and reports to Ted. Read-only. Run `/fred-audit`. [FRED.md](FRED.md)
- **Frank**, operations scout: watches GitHub, live sites, watcher and digest facts and server health, and reports evidence, urgency, blockers and the next action to Ted. Read-only, enforced in code. Run `/frank-scan`. [FRANK.md](FRANK.md)
- **Popo**, safety and security: reviews PRs for security problems, scans for leaked secrets and vulnerable dependencies, flags phishing and audits the team's actions against their briefs. Read-only, enforced in code; every finding goes to Ted. Run `/popo-check`. [POPO.md](POPO.md)
- **Ben**, finance: tracks invoices, bills, subscriptions and spend, and drafts invoices and reminders for Ted. Never pays, never sends; enforced in code. [BEN.md](BEN.md)
- **Mimi**, marketing: plans content and campaigns and drafts posts, emails and page copy. Never posts, sends or spends; enforced in code. [MIMI.md](MIMI.md)
- **Kojo**, sales: works out who buys, drafts pitches and outreach, and owns FloorTest's `docs/rollout/sales.md` (changes go through Pho as a PR). Never sends, posts or spends; enforced in code. [KOJO.md](KOJO.md)
- **Lawyer K**, legal: reads contracts, terms, policies, licences, NDAs, platform rules and each project's legal pages, flags risks and gaps against Maxwell's rules, and drafts redlines and policy text in its report for Maxwell to review. An AI assistant, not legal advice. Never sends, signs, accepts, files or edits a legal page; enforced in code. [LAWYER-K.md](LAWYER-K.md)
- **Paul**, customer support: sorts customer messages, drafts replies and help articles, reports repeat problems. Never sends, never refunds; enforced in code. [PAUL.md](PAUL.md)
- **Sam**, tester: runs the checks and the app on every device size and reports bugs with steps to reproduce. Never fixes code. [SAM.md](SAM.md)
- **Jessy**, designer: reviews screens and writes the design spec Pho builds from. Never changes code. [JESSY.md](JESSY.md)

- `mod/`: Ted inside Claude (a Claude Code mod). Task board panel, `/ted-brief`, `/ted-git`, `/ted-triage`, `/ted-wrap`, `/fred-audit`, `/frank-scan`, `/popo-check`, a team action log, and specialists (researcher, writer, Pho, Ama, Fred, Frank, Popo, Ben, Mimi, Paul, Sam, Jessy) Ted can delegate to.
- `service/`: Ted always on, with provider-neutral execution, Codex/Claude subscription runners and opt-in Anthropic/OpenAI API adapters, a standalone CLI and durable SQLite tasks/runs. See [migration status](service/PROVIDER-MIGRATION.md); the Claude mod remains separate for now. A small server that messages Maxwell, takes calls, and sends the 06:42 brief and 17:43 wrap. See `service/README.md` to deploy.

Portable team context: [identity migration](service/IDENTITY-MIGRATION.md) now stores repository roles, per-agent memory and skill documents in Maxbot-owned SQLite with reviewed import/export. The established Hermes team’s historical state still requires an approved export; the standalone runtime is not yet a complete migration.

Teaching the team: tell Ted how an agent should work from now on and he proposes it as a lesson, with your own words quoted; press Approve in the My team pane, or type `/lesson approve`, and that agent gets it on every run. Nothing becomes a lesson without your click or your typed command. See `mod/README.md`.

Adding a team member: add an entry to `TEAM` in `mod/hooks/register.tsx`.

Hard stops: the mod blocks pushing to main, merging PRs, deleting remote branches and reading `.env` files for Ted and every specialist, whatever the prompt says. Inside Ama's runs it also blocks every tool that sends, changes the calendar, deletes or labels mail, or touches settings, sign-ins or payments: she reads and drafts only.

## Checks

CI (`.github/workflows/ci.yml`) runs on every pull request and on pushes to main. Run the same checks locally:

- `service/`: `npm ci`, then `npm run typecheck`, `npm run lint` and `npm test`.
- `mod/`: `claude plugin validate mod` and `claude plugin test mod` from the repo root. A full `tsc` of the mod needs the API types Claude Code lays in `mod/.claude-plugin/types/` when it loads the mod, so run it locally (`npx tsc -p mod`) after loading the mod once; CI can't, because those types only exist inside a running session.

Every action in the workflow is pinned to a commit SHA; Dependabot (`.github/dependabot.yml`) proposes weekly updates for the actions, the service's npm packages and the CI's Claude Code pin.
