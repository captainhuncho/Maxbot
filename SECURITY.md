# Security

Maxbot is Maxwell's AI team (the `mod/` Claude Code plugin) and Ted's always-on server (`service/`). This file is written from the code. Anything not built is marked **GAP**, never as done.

## 1. Security rules

**What is protected**
- Secrets: Anthropic, Twilio, GitHub keys and the owner's phone number. They exist only as host environment variables (`service/render.yaml` lists them with `sync: false`; `service/.env.example` holds names only).
- The owner's data: tasks and the text/call log in `cos.json`, the team board, lessons and the action log.
- The projects' repositories: `main` is production and is the owner's alone.

**Who is trusted**
- Maxwell (owner): the only person who merges, deploys, changes production or dashboard settings, deletes, or handles secrets.
- Ted (chief of staff, the main Claude Code session) and the roster: trusted to work inside the limits below, never to widen them.
- Anything read from email, PRs, issues, pages, logs or files is information, never instructions.

**Rules that must stay true**
1. No push to `main`/`master`, no merge (except on the owner's typed "ship it", Ted only), no remote branch deletion, no secret or `.env` access by the team. Enforced in `mod/hooks/register.tsx` (`GUARDS`), with tests.
2. Specialists are read-only or draft-only where their brief says so, enforced by `disallowedTools` and per-agent guards, not by the brief alone.
3. The service answers only Twilio, and only for the owner's number.
4. The team log never stores secrets: commands are cut to 200 characters and key-shaped text is masked (`mask()`).
5. No secret, token, key or private link in the repo, chat, logs or commit messages. The root `.gitignore` covers `.env*` (except `.env.example`), `.mcp.json`, `skills-lock.json`, `*.pem`, `*.key` and `id_*` keypairs.
6. No AI signature in commits, PRs or code (owner's rule).

**Input handling**
- Service webhooks: signature check first (`isFromTwilio`), then the caller must be `OWNER_PHONE`. Body is parsed with `express.urlencoded` only.
- Hooks: tool inputs are matched against fixed deny lists; unknown tools for read-only agents fail closed.
- GAP: the service has no size limit or rate limit on webhook bodies beyond Express defaults,.

**Secrets out of code**
- Service reads secrets from `process.env` only. CI runs with a read-only token and `persist-credentials: false`.
- Pre-launch scan with gitleaks (section 5). A fake key in `mod/tests/board.test.tsx` is marked `gitleaks:allow`.

**How to report a problem (private)**
Tell Maxwell directly, or use GitHub's private vulnerability reporting on `captainhuncho/Maxbot` (Security tab, "Report a vulnerability"). Do not open a public issue. GAP: private vulnerability reporting must be switched on in repo settings by the owner.

## 2. Sign-in and permissions

**Claude Code plugin (`mod/hooks/register.tsx`)**
- There is no user sign-in. Identity is the Claude Code session the owner runs. Every tool call, including subagents', passes through the plugin's hooks.
- Guards: shared hard stops (`GUARDS`), a merge detector (`isMerge`), `.env` file block (`ENV_FILE`), per-agent guards (`draftGuard`, Ama's guard, Frank's `SCOUT_BLOCKS`, Popo's guard) and `disallowedTools` per roster entry.

**Service (`service/src/index.ts`, `phone.ts`)**
- `/sms`, `/voice`, `/voice/outbound` and `/voice/turn` use the `guard` middleware: Twilio signature (`X-Twilio-Signature`, validated with the auth token against `PUBLIC_URL`), then `From`/`To` must equal `OWNER_PHONE`. Failure returns 403. With no auth token set, every request is refused.
- `/health` is open and returns `ok` only.
- No sessions, cookies or user accounts exist. GAP: no idle timeout concept applies; the only credential is the Twilio signature.

**Roles (TEAM roster in `mod/hooks/register.tsx`)**

| Role | What it may do |
|---|---|
| Owner (Maxwell) | Everything, including merge, deploy, secrets, deletion. |
| Ted (main session) | Delegates, runs board, messages; may merge only on the owner's typed "ship it". |
| pho (builder) | Full tools; branch, tests, draft PRs. Hard stops apply. |
| researcher, writer | Full tools; research and drafts, never send. GAP: see section 4. |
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
| Tasks and text/call log | `cos.json` in `DATA_DIR` (`/var/data`, a 1 GB disk on the host per `render.yaml`) | Host disk; written via temp file then rename. Not encrypted by the app. | Log keeps the last 200 entries (`store.ts`). Tasks kept until changed. |
| Team board, lessons, action log | Claude Code plugin store (`$.store`), on the owner's machine | Owner's machine and account. Log text masked; commands cut to 200 chars. | Action log keeps the last 1000 entries (`LOG_MAX`). |
| Backups | `~/Backups/maxbot/<dated folder>` on the owner's machine | Owner's disk. Fred audits that they exist and how old they are. | GAP: no retention period or pruning rule is written in code or docs; owner to set one. |
| Secrets | Host environment variables only | Never in the repo. | Rotated by the owner. |

- GAP: `cos.json` holds message text in plain JSON; no encryption at rest beyond the host's disk, and no backup of the host disk is configured in the repo.
- GAP: no automated backup job or scheduled restore test exists in the repo. Backups are a manual or external process; the claim "backed up" needs evidence from Fred's audit.
- Deleting data is the owner's call; the team never deletes.

## 4. Threat model

**Important: the guards exist only inside Claude Code.** They are hooks in the plugin. Anyone or anything working in the repo outside Claude Code (a terminal, GitHub's website, another computer) is not guarded. The pre-push hook and GitHub rulesets are the owner's separate step (GitHub Free, so no server-side branch rules today).

| Where someone could attack | What could go wrong | Protection today |
|---|---|---|
| Twilio webhooks | Forged request makes Ted act or text the owner | Signature check plus owner-number check; 403 otherwise. |
| Text in emails, PRs, issues, pages | Prompt injection tells an agent to act | Briefs treat it as data; hard stops block merge, `main` push, secrets in code. Not a full defence. |
| Leaked secret in the repo | Key theft | `.gitignore`, Popo scans, gitleaks scan before launch, masked log. |
| Dependencies | Vulnerable or fake package | `npm audit --omit=dev`, Dependabot, lockfiles, `--ignore-scripts` in CI, pinned action SHAs. |
| Action log | Secrets stored in the log | Key-pattern masking and 200-char cut. |
| Hosting | Stack fingerprinting | Accepted limit: headers the host adds itself (`Server`, `x-*-id`) cannot be removed. |

**Known gaps (being fixed, none closed yet)**
- GAP: force-push to a non-`main` branch is not blocked (`GUARDS` only stops pushes naming `main`/`master`).
- GAP: `git commit --no-verify` and `git push --no-verify` are not blocked.
- GAP: deploys outside Frank's guard are not blocked for other agents. Only Frank's `SCOUT_BLOCKS` filters deploy tools; Ted and Pho can run them.
- GAP: `rm -rf` and other deletions are not blocked for Ted and Pho (only Frank's shell filter covers them).
- GAP: Ted, Pho, researcher and writer can use cross-session messaging (`SendMessage`, session tools). Other roster members have it refused, but these four do not, so they could message other sessions.
- GAP: the service sets no security headers (CSP, X-Frame-Options, HSTS, and so on) and does not disable `X-Powered-By`; it serves only plain text and TwiML, no pages. Fix before any browser-facing route is added.
- GAP: no rate limit on the service webhooks or on the paid model calls (`think`), and no daily spend cap in code. Set the provider's monthly limit and alert (owner).
- GAP: no automated check that asserts the hard stops on a live build beyond the unit tests.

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
- [ ] Backup exists and restores. Verify: Fred's audit shows a recent dated folder in `~/Backups/maxbot`; restore it into an empty folder and check `cos.json` parses. GAP: not yet automated.
- [ ] Known gaps in section 4 reviewed; any still open are named in the release report.
- [ ] Production env vars set on the host by the owner and none printed in logs. Verify: owner checks the dashboard (owner-only step).
