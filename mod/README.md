# Chief of staff

The first member of an AI team. It runs as your main Claude session and keeps a shared task board that future specialist agents plug into.

- **Board pane** (`/ted`): what needs you, what the team is on, what got done. Tick a task to close it.
- **`/ted-brief`**: morning brief from calendar, email and the board.
- **`/ted-triage`**: sorts your inbox into needs-you, can-handle (drafts replies, never sends) and FYI.
- **`/ted-wrap`**: end-of-day wrap.
- **Board tool** the model uses to add and update tasks; tasks persist across sessions.
- **Team**: specialists registered as agent types (`chief-of-staff:researcher`, `chief-of-staff:writer`, `chief-of-staff:pho`, the builder; see `PHO.md`). Hire a new one by adding an entry to `TEAM` in `hooks/register.tsx`.

Gmail and Google Calendar connectors are used when connected. It drafts; you approve anything that leaves your hands.

**Hard stops** apply to the chief and every specialist: Bash `git push` to main, `gh pr merge`, remote branch deletes, `gh secret`, and reading or editing `.env` files are refused, as is the GitHub merge tool.
