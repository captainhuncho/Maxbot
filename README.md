# Maxbot

Maxwell's AI team, led by **Ted**, the chief of staff. Ted's brief is in [TED.md](TED.md).

Team:
- **Frank**, the operations scout ([FRANK.md](FRANK.md)): watches GitHub, live sites, watcher and digest facts and server health, and reports evidence, urgency, blockers and the next action to Ted. Read-only, enforced in code. Run `/frank-scan`.

- `mod/`: Ted inside Claude (a Claude Code mod). Task board panel, `/ted-brief`, `/ted-triage`, `/ted-wrap`, and specialists (researcher, writer) Ted can delegate to.
- `service/`: Ted always on. A small server that messages Maxwell, takes calls, and sends the 07:00 brief and 18:00 wrap. See `service/README.md` to deploy.

Adding a team member: add an entry to `TEAM` in `mod/hooks/register.tsx`.
