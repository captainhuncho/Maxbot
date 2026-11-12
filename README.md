# Maxbot

Maxwell's AI team, led by **Ted**, the chief of staff.

- **Ted**, chief of staff: [TED.md](TED.md)
- **Pho**, builder: investigates bugs, prepares changes on its own branch, runs tests, drafts PRs. Never merges. [PHO.md](PHO.md)

- `mod/`: Ted inside Claude (a Claude Code mod). Task board panel, `/ted-brief`, `/ted-triage`, `/ted-wrap`, and specialists (researcher, writer, Pho the builder) Ted can delegate to.
- `service/`: Ted always on. A small server that messages Maxwell, takes calls, and sends the 07:00 brief and 18:00 wrap. See `service/README.md` to deploy.

Adding a team member: add an entry to `TEAM` in `mod/hooks/register.tsx`.

Hard stops: the mod blocks pushing to main, merging PRs, deleting remote branches and reading `.env` files for Ted and every specialist, whatever the prompt says.
