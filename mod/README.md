# Chief of staff

The first member of an AI team. It runs as your main Claude session and keeps a shared task board that future specialist agents plug into.

- **Board pane** (`/ted`): what needs you, what the team is on, what got done. Tick a task to close it.
- **`/ted-brief`**: morning brief from calendar, email and the board.
- **`/ted-git`, `/ted-triage`**: sorts your inbox into needs-you, can-handle (drafts replies, never sends) and FYI.
- **`/ted-wrap`**: end-of-day wrap.
- **`/fred-audit`**: Fred, the archivist, audits backups, docs and stale work across projects (read-only) and Ted reports the gaps.
- **Board tool** the model uses to add and update tasks; tasks persist across sessions.
- **Team**: specialists registered as agent types (`chief-of-staff:researcher`, `chief-of-staff:writer`, `chief-of-staff:archivist` = Fred). Hire a new one by adding an entry to `TEAM` in `hooks/register.tsx`.

Gmail and Google Calendar connectors are used when connected. It drafts; you approve anything that leaves your hands.
