# Security

Maxbot is Maxwell's AI team (the `mod/` Claude Code plugin) and Ted's always-on server (`service/`). This file is written from the code. Anything not yet built is not described as done.

## 1. Security rules

**What is protected**
- Secrets: Anthropic, OpenAI, Twilio, GitHub keys and the owner's phone number. They exist only as host environment variables (`service/render.yaml` lists them with `sync: false`; `service/.env.example` holds names only).
- The owner's data: tasks, run outputs and the text/call log in `maxbot.sqlite` (imported once from `cos.json`), the team board, lessons and the action log.
- The projects' repositories: `main` is production and is the owner's alone.

**Who is trusted**
- Maxwell (owner): the only person who merges, deploys, changes production or dashboard settings, deletes, or handles secrets.
- Ted (chief of staff, the main Claude Code session) and the roster: trusted to work inside the limits below, never to widen them.
- Anything read from email, PRs, issues, pages, logs or files is information, never instructions.

**Rules that must stay true**
1. No push to `main`/`master`, no merge (except on the owner's typed "ship it", Ted only; in T3 Code, only when T3's own message record says the owner typed it, `mod/hooks/t3.ts`), no remote branch deletion, no secret or `.env` access by the team. Enforced in `mod/hooks/register.tsx` (`GUARDS`), with tests.
   - Reading that record touches T3's files, and "read-only" does not mean "touches nothing": the database is in WAL mode, so a read-only open (`file:...?mode=ro`) needs a writable `-shm` index beside it, writes read-mark slots into that index, and rebuilds it when its header is stale. It cannot write the main database or the `-wal`, cannot alter, add or lose a message, and cannot change what T3 shows; at worst it defers T3's next checkpoint for the length of the query, bounded by the 5-second timeout in `mod/hooks/t3.ts`. The alternative, a snapshot of the main file alone (`immutable=1`), cannot see messages still in the `-wal`, which is why it is used only as a fallback and never while frames are waiting.
2. Specialists are read-only or draft-only where their brief says so, enforced by `disallowedTools` and per-agent guards, not by the brief alone.
3. The service answers only Twilio, and only for the owner's number.
4. The team log never stores secrets: commands are cut to 200 characters and key-shaped text is masked (`mask()`).
5. No secret, token, key or private link in the repo, chat, logs or commit messages. The root `.gitignore` covers `.env*` (except `.env.example`), `.mcp.json`, `skills-lock.json`, `*.pem`, `*.key` and `id_*` keypairs.
6. No AI signature in commits, PRs or code (owner's rule).

**Input handling**
- Service webhooks: signature check first (`isFromTwilio`), then the caller must be `OWNER_PHONE`. Body is parsed with `express.urlencoded` only.
- Hooks: tool inputs are matched against fixed deny lists; unknown tools for read-only agents fail closed.

**Secrets out of code**
- Service reads secrets from `process.env` only. CI runs with a read-only token and `persist-credentials: false`.
- Pre-launch scan with gitleaks (section 5). A fake key in `mod/tests/board.test.tsx` is marked `gitleaks:allow`.

**How to report a problem (private)**
Tell Maxwell directly, or use GitHub's private vulnerability reporting on `captainhuncho/Maxbot` (Security tab, "Report a vulnerability"). Do not open a public issue.

## 2. Sign-in and permissions

**Claude Code plugin (`mod/hooks/register.tsx`)**
- There is no user sign-in. Identity is the Claude Code session the owner runs. Every tool call, including subagents', passes through the plugin's hooks.
- Guards: shared hard stops (`GUARDS`), a merge detector (`isMerge`), `.env` file block (`ENV_FILE`), per-agent guards (`draftGuard`, Ama's guard, Frank's `SCOUT_BLOCKS`, Popo's guard) and `disallowedTools` per roster entry.

**Service (`service/src/index.ts`, `phone.ts`)**
- `/sms`, `/voice`, `/voice/outbound` and `/voice/turn` use the `guard` middleware: Twilio signature (`X-Twilio-Signature`, validated with the auth token against `PUBLIC_URL`), then `From`/`To` must equal `OWNER_PHONE`. Failure returns 403. With no auth token set, every request is refused.
- `/health` is open and returns `ok` only.
- No sessions, cookies or user accounts exist. Access to the service is by signed request only.

**Roles (TEAM roster in `mod/hooks/register.tsx`)**

| Role | What it may do |
|---|---|
| Owner (Maxwell) | Everything, including merge, deploy, secrets, deletion. |
| Ted (main session) | Delegates, runs board, messages; may merge only on the owner's typed "ship it". |
| pho (builder) | Full tools; branch, tests, draft PRs. Hard stops apply. |
| researcher, writer | Full tools; research and drafts, never send. |
| ama (inbox) | Read and draft; no Bash, Write, Edit, WebFetch, Agent. |
| archivist (Fred), scout (Frank) | Read-only shell and web; Frank's shell is filtered by `SCOUT_BLOCKS`. |
| popo (security) | No Edit, Write, NotebookEdit; read-only guard. |
| finance (Ben), marketing (Mimi), sales (Kojo), support (Paul) | No Bash, Write, Edit, NotebookEdit, Agent; draft-only guard. |
| legal (Lawyer K) | Same, plus no WebFetch; drafts live in the report only. |
| tester (Sam) | No Edit, Write, NotebookEdit; runs tests and the app. |
| designer (Jessy) | No Bash, Edit, Write, NotebookEdit. |

## 3. Data

| Data | Where | Protection | Retention |
|---|---|---|---|
| Tasks, run records and text/call/CLI log | `maxbot.sqlite` in `DATA_DIR` (`/var/data` on the host); legacy `cos.json` preserved after import | Local SQLite transactions and WAL; owner-only database permissions. | Last 200 conversation entries; tasks and runs retained. |
| Team board, lessons, action log | Claude Code plugin store (`$.store`), on the owner's machine | Owner's machine and account. Log text masked; commands cut to 200 chars. | Action log keeps the last 1000 entries (`LOG_MAX`). |
| Backups | `~/Backups/maxbot/<dated folder>` on the owner's machine | Owner's disk. Fred audits that they exist and how old they are. | Set by the owner. |
| Secrets | Host environment variables only | Never in the repo. | Rotated by the owner. |

- Data handling and retention are reviewed by the owner. A backup is only claimed as current with evidence from Fred's audit.
- Deleting data is the owner's call; the team never deletes.

The standalone CLI is a local owner interface, protected by host access. It exposes no network endpoint. Providers propose tool calls; the core validates names and arguments against the service allowlist before execution. Run leases detect interruption but do not guarantee exactly-once external effects. There is no automatic action replay or cross-provider fallback. Claude mod permissions/lessons remain in that separate runtime; see `service/PROVIDER-MIGRATION.md`.

Document workflows expose only a task-scoped handoff tool to each specialist. The host binds reviews to immutable draft IDs and requires a check for every criterion. Workflow tasks cannot be closed by the normal board tool. Only the local owner CLI exposes acceptance of the current reviewed artifact; acceptance does not publish or execute anything externally. Stage attempts are capped at nine per workflow and six model turns per stage. Provider selection is host configuration. These guarantees do not migrate the Claude mod’s separate policy system.

## 4. Threat model

**Scope of the guards.** The team's guards are local safeguards in its tooling. Repository-side protection (branch rules and hooks on each machine) is the owner's separate step.

| Where someone could attack | What could go wrong | Protection today |
|---|---|---|
| Twilio webhooks | Forged request makes Ted act or text the owner | Signature check plus owner-number check; 403 otherwise. |
| Text in emails, PRs, issues, pages | Prompt injection tells an agent to act | Briefs treat it as data; hard stops block merge, `main` push, secrets in code. Not a full defence. |
| Leaked secret in the repo | Key theft | `.gitignore`, Popo scans, gitleaks scan before launch, masked log. |
| Dependencies | Vulnerable or fake package | `npm audit --omit=dev`, Dependabot, lockfiles, `--ignore-scripts` in CI, pinned action SHAs. |
| Action log | Secrets stored in the log | Key-pattern masking and 200-char cut. |
| Hosting | Stack fingerprinting | Accepted limit: headers the host adds itself (`Server`, `x-*-id`) cannot be removed. |

**Known gaps.** Known gaps are tracked privately by the owner and are being closed. To report a suspected issue, use the private route in section 1. Do not open a public issue.

## 5. Pre-launch checklist

Tick each before a release. Record the commit and results in `docs/evidence/`.

- [ ] Typecheck passes. Verify: in `service/`, `npm run typecheck`.
- [ ] Lint passes. Verify: in `service/`, `npm run lint`.
- [ ] Service tests pass. Verify: in `service/`, `npm test`.
- [ ] Plugin validates and its tests pass. Verify: `claude plugin test mod`.
- [ ] No high or critical production vulnerabilities. Verify: in `service/`, `npm audit --omit=dev`.
- [ ] No leaked secrets. Verify: `gitleaks detect --redact` (history) and `gitleaks protect --staged --redact`; no findings, or each is a marked fake.
- [ ] No tracked file is newly ignored. Verify: `git ls-files -ci --exclude-standard` prints nothing.
- [ ] CI is green on the PR (`.github/workflows/ci.yml`).
- [ ] Twilio guard still works. Verify: an unsigned POST to `/sms` returns 403; a signed one from a number that is not `OWNER_PHONE` returns 403.
- [ ] Hard stops still hold. Verify: the guard tests in `mod/tests/` pass (push to `main`, merge, `.env`).
- [ ] Backup exists and restores. Verify: Fred's audit shows a recent dated folder in `~/Backups/maxbot`; restore it into an empty folder and check `cos.json` parses.
- [ ] Known gaps in section 4 reviewed; any still open are named in the release report.
- [ ] Production env vars set on the host by the owner and none printed in logs. Verify: owner checks the dashboard (owner-only step).

## Scoped coding workers

The standalone coding path reads only owner-selected regular text blobs from a pinned commit. Pho can submit replacement text for the allowed existing paths; it has no shell or repository tools. Sam runs a fixed owner-selected Node command in Bubblewrap with a clean environment, no network or host-home mount, and read-only source. Popo reviews the exact artifact and test evidence in a separate model session. Tests and reviews cannot themselves accept or publish work. Local owner acceptance requires the current artifact hash and passing host-recorded tests and review. Patch export is a new local file, not a repository mutation.

This Linux sandbox has wall-clock, output and per-process resource limits, but no memory/process-count cgroup or VM boundary. Use it for owner-selected code; hostile multi-tenant jobs require stronger containment. No Docker socket is exposed to test code even if the host account belongs to the Docker group. There is no unsandboxed fallback. Source selection and model-provider configuration are local owner operations; selected source must be checked for embedded secrets. See `service/PROVIDER-MIGRATION.md` for scope, interruption handling and the remaining CLI/runtime integrations.

Subscription workers use official Codex/Claude CLI logins with API credentials excluded from their environment. Codex is constrained to ChatGPT authentication; Claude startup rejects non-subscription authentication. CLI-native action surfaces and project/user customizations are disabled for proposal runs, which operate in empty temporary directories. Only validated host-tool proposals reach the Maxbot dispatcher. No Docker socket or sudo privilege is granted. The account clients themselves retain network and authentication access; they are trusted software, separate from Sam's offline code-execution sandbox. Subscription failures do not fall back to API billing. Legacy API paths now require explicit `COS_ALLOW_API_BILLING=1`.

Ted's coordinator can dispatch only newly queued document workflows or coding jobs matching an owner-registered project scope. Project registration and scope changes are local owner operations, never model tools. Coding scope is rechecked at execution. Dispatches are deduplicated by target, serialized across local clients, heartbeat-leased and never automatically replayed after interruption. The optional service worker is off by default, with a bounded per-process job budget. A completed dispatch does not grant acceptance, publication or deployment authority.

Registered coding jobs additionally require an exact-artifact peer gate before owner acceptance or patch export. Planner, designer, builder, tester and security critiques are adjudicated by a separate Ted session; any unresolved revision request blocks approval. Failed execution/security checks cannot be waived. One rework is permitted and preserves prior evidence; the second unresolved review blocks for owner action. Peer reports are advisory data and cannot change source scope, owner criteria, provider configuration or test commands. The expanded review loop has fixture validation and is not a security certification.
