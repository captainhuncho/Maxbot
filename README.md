# Maxbot

Maxwell's AI team, led by **Ted**, the chief of staff. Ted's brief is in [TED.md](TED.md).

Team:
- **Fred**, the archivist ([FRED.md](FRED.md)): audits backups, docs and stale work across all projects and reports to Ted. Read-only. Run `/fred-audit`.

- `mod/`: Ted inside Claude (a Claude Code mod). Task board panel, `/ted-brief`, `/ted-git`, `/ted-triage`, `/ted-wrap`, and specialists (researcher, writer) Ted can delegate to.
- `service/`: Ted always on. A small server that messages Maxwell, takes calls, and sends the 07:00 brief and 18:00 wrap. See `service/README.md` to deploy.

Adding a team member: add an entry to `TEAM` in `mod/hooks/register.tsx`.
