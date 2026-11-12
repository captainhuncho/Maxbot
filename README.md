# Maxbot

Maxwell's AI team, led by **Ted**, the chief of staff.

- **Ted**, chief of staff: [TED.md](TED.md)
- **Pho**, builder: investigates bugs, prepares changes on its own branch, runs tests, drafts PRs. Never merges. [PHO.md](PHO.md)
- **Ama**, inbox coordinator: triages Gmail and the calendar, flags urgent and waiting items, drafts replies and invitations for Ted. Never sends. [AMA.md](AMA.md)
- **Fred**, archivist: audits backups, docs and stale work across all projects and reports to Ted. Read-only. Run `/fred-audit`. [FRED.md](FRED.md)
- **Frank**, operations scout: watches GitHub, live sites, watcher and digest facts and server health, and reports evidence, urgency, blockers and the next action to Ted. Read-only, enforced in code. Run `/frank-scan`. [FRANK.md](FRANK.md)

- `mod/`: Ted inside Claude (a Claude Code mod). Task board panel, `/ted-brief`, `/ted-git`, `/ted-triage`, `/ted-wrap`, `/fred-audit`, `/frank-scan`, and specialists (researcher, writer, Pho, Ama, Fred, Frank) Ted can delegate to.
- `service/`: Ted always on. A small server that messages Maxwell, takes calls, and sends the 07:00 brief and 18:00 wrap. See `service/README.md` to deploy.

Adding a team member: add an entry to `TEAM` in `mod/hooks/register.tsx`.

Hard stops: the mod blocks pushing to main, merging PRs, deleting remote branches and reading `.env` files for Ted and every specialist, whatever the prompt says. Inside Ama's runs it also blocks every tool that sends, changes the calendar, deletes or labels mail, or touches settings, sign-ins or payments: she reads and drafts only.
