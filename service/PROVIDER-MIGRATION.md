# Provider-independent runtime: phases 1–5

**Continuity requirement:** Maxwell's primary Ted and team originate on Hermes. The implementation below is execution infrastructure, not a completed migration of those agents or their memories, skills and commitments. Preserve the established team through the [Hermes continuity plan](HERMES-CONTINUITY.md).

Implemented in this change:

- `src/core/runtime.ts`: provider-neutral tool dispatch, argument validation, sequential execution, bounded turns, and explicit completion states.
- `src/providers/`: Subscription-backed Codex/Claude CLI adapters, plus opt-in Anthropic Messages and OpenAI Responses adapters. Only the selected adapter is initialized. No automatic cross-provider fallback.
- `src/core/store.ts`: SQLite tasks, recent conversations and run records, shared by local clients and independent of Claude Code.
- `src/core/run.ts`: durable run status, step checkpoints, per-task exclusion and interrupted-run detection.
- `src/cli.ts`: local owner interface without Claude Code, Hermes, Twilio credentials, a web server or scheduled jobs.

The service preserves its existing capabilities: board operations, GitHub/site reads and contacting the owner. All proposed model calls pass through the same host dispatcher. Unknown tools and invalid arguments are rejected. This is not a migration of the Claude mod's specialist permissions or approval system.

## Portable team context

The identity migration now stages, reviews, activates and exports versioned role, memory, skill and lesson records in local SQLite. Activated per-agent context reaches the coordinator and worker sessions without Hermes. Repository baseline import and an offline restore test are complete; actual Hermes historical state and full skill portability remain pending. See [IDENTITY-MIGRATION.md](IDENTITY-MIGRATION.md).

## Configure

Requires Node 24 or later. In `service/`, run `npm ci --ignore-scripts` and `npm run build`.

The default provider is now `codex-cli`, using the official CLI's existing ChatGPT login. Select `claude-cli` for an existing Claude Code subscription login. Leave `COS_MODEL` unset to use the CLI default, or choose a model available through that subscription. The CLIs must be installed and signed in under the account running Maxbot. Existing API configurations now fail closed unless the owner explicitly sets `COS_ALLOW_API_BILLING=1`.

API adapters remain available only with that explicit opt-in: `COS_PROVIDER=openai` requires `COS_MODEL` and `OPENAI_API_KEY`; `anthropic` requires `ANTHROPIC_API_KEY` and optionally `COS_MODEL`. Provider selection never automatically falls back. OpenAI API requests use `store: false`; provider-native continuation is retained locally for one turn. Subscription adapters instead use each vendor's official CLI and its applicable subscription/data policies.

## Use without an agent host

Run from `service/`, with the same absolute `DATA_DIR` as the service:

```sh
node dist/cli.js tasks
node dist/cli.js task-add "Summarize open FloorTest work"
node dist/cli.js task-run 1
node dist/cli.js runs
node dist/cli.js ask "What is waiting on me?"
```

Development equivalent: `npm run ted -- tasks`. Listing tasks/runs and adding a task need no model credentials. Running or asking requires the selected provider. Phone operations still require Twilio; other work does not.

Only tasks owned by `chief` or `ted` can run through `task-run`; the separate workflow commands execute the scoped specialist pipeline below. It does not pretend to execute Pho or other specialists. A successful run stores its answer and leaves the task `waiting` for review, not `done`. The CLI is a local owner interface protected by host filesystem access, not a remote authentication API.

## Storage migration and recovery

On first startup, `DATA_DIR/maxbot.sqlite` imports tasks and the last 200 conversation entries from `cos.json`. The original file is unchanged. Import and its completion marker are transactional; a malformed legacy file stops startup rather than silently resetting the board. Later startups use SQLite, not the old JSON file. The database contains private conversation text and output; keep `DATA_DIR` private. Database permissions are set to owner read/write. Run records are retained until an owner-defined retention policy is added.

Back up `DATA_DIR` before deployment. For a consistent filesystem backup, stop the service and any CLI writers, then back up the directory including SQLite WAL files. Rolling back the code to the old JSON service does not export newer SQLite changes; the old JSON is a pre-migration snapshot, not a live mirror.

Task claims are transactional across clients using the same local database. Runs have a two-minute lease refreshed at model/tool boundaries. Reading runs or claiming work marks expired runs `interrupted`; the task waits for review. No side-effecting action is automatically replayed. Review the saved record and external effects before explicitly starting a new run. This detects interruption; it does not resume a model halfway through a turn. Do not put SQLite on a network filesystem or run separate hosts with independent copies and expect shared state.

## Remaining phases

The existing Claude mod remains unchanged and keeps its own store, UI, lessons and approval hooks. It has not yet been connected to this database. The full team is therefore not yet independent of Claude.

Next: define a host-authenticated task/approval API, adapt the mod to it, migrate lessons and role policies with provenance, and extend the scoped coding workers below to broader repository and dependency profiles. Then add a provider-independent UI. No new network control endpoint or broader worker permissions are introduced by this change.

## Verification

Offline SDK transport tests cover both providers' tool round trips; runtime tests cover tool validation, sequential effects, duplicate call IDs, redacted tool errors, incomplete/refused output and step limits. Storage tests cover multi-client updates, one-time legacy import, failed import recovery, duplicate claims, expired runs and durable deliverables. Live provider credentials are not needed for these tests. A live model call is still required before production rollout.

## Phase 3: scoped specialists and durable handoffs

The service now includes a supplied-context document workflow: **planner → writer → reviewer → owner acceptance**. These are logical worker roles, independent of a provider. The existing Claude roster is not re-registered or replaced by these roles. This pipeline does not browse, run code, edit repositories, send messages, or publish documents.

Each stage gets a fresh model session and exactly one host-defined tool, `submit_handoff`. It receives only this workflow's brief, acceptance criteria, and appropriate upstream artifacts. The reviewer sees the brief and exact draft, not the writer's conversation or plan. Each review must reference the current draft ID and cover every criterion with evidence. Passing checks are a model assessment, not proof of factual correctness. Only a local owner command can accept the exact reviewed artifact; acceptance records a decision and closes the task, but performs no external publication.

```sh
node dist/cli.js team
node dist/cli.js workflow-create "Draft launch update" "Private beta; pricing is undecided" "Say private beta" "Do not invent pricing"
node dist/cli.js workflow-run <workflow-id>
node dist/cli.js workflow-show <workflow-id>
node dist/cli.js workflow-accept <workflow-id> <draft-artifact-id>
```

Ted can queue work with `workflow_create` and inspect it with `workflow_status`. Creating a workflow does not start a worker. Ted can request execution with `team_dispatch`; the separate team worker consumes that queue. The owner may also invoke `workflow-run`. Neither Ted nor a worker has an acceptance tool. Normal board updates and generic task runners refuse workflow-managed tasks so they cannot bypass the review state machine.

Review blocks, provider failures, missing handoffs, refusals, budget exhaustion and expired leases leave a visible blocked workflow. Inspect it, then explicitly use `workflow-retry <id>` followed by `workflow-run <id>`. A blocked review restarts at the draft stage and retains earlier artifacts/reviews. A new draft has a new ID and invalidates the previous review. A workflow has at most nine stage attempts, each with at most six model turns. No automatic retry or provider fallback occurs. Successful stage handoffs commit with their run and board state in one transaction; after restart, execution continues from the next unfinished stage.

Optional host configuration for each logical role:

- `COS_PLANNER_PROVIDER` / `COS_PLANNER_MODEL`
- `COS_WRITER_PROVIDER` / `COS_WRITER_MODEL`
- `COS_REVIEWER_PROVIDER` / `COS_REVIEWER_MODEL`

Absent overrides inherit the service selection. Switching a role to OpenAI requires its matching model when the service uses Anthropic; it never inherits a Claude model name. A reviewer can use a different provider, but that is not required and is never selected automatically. Handoff text cannot change provider selection, permissions or acceptance criteria.

Remaining work: shared lessons and permission/approval migration from the Claude mod; a remote authenticated worker interface; Gemini CLI integration and broader coding profiles; and a dashboard. Document workers only produce and review supplied-context text; the bounded coding path is described below. A live Codex/Claude subscription pilot has passed; no production deployment has been performed.


## Phase 4: Pho → Sam → Popo → owner

A separate coding path now creates a reviewable patch from a pinned Git commit. Pho proposes edits through the same interchangeable provider adapters. Sam is a deterministic test runner, not a model reporting that tests passed. Popo uses a fresh model session to review the exact source, edits and captured test evidence. Both a passing test process and a complete passing review are required before owner acceptance. Model review remains an assessment, not a security certification.

This first coding profile supports small, dependency-free Node projects: at most 40 selected UTF-8 files, a 240 KB source context, and changes to existing regular files only. Only explicitly selected committed blobs are read; uncommitted work is not included or changed. Symlinks, submodules, dot paths, common secret paths and binary files are excluded. The owner must ensure the selected source contains no credentials before sending it to the configured provider. Keep test files outside `editable` when they must remain unchanged.

Create an owner-authored JSON brief outside model output:

```json
{
  "repo": "/absolute/path/to/project",
  "title": "Fix addition",
  "request": "Correct the addition function without changing its public interface.",
  "criteria": ["Adds two numbers and passes the existing regression check"],
  "files": ["sum.cjs", "sum.test.cjs"],
  "editable": ["sum.cjs"],
  "testArgv": ["node", "sum.test.cjs"]
}
```

```sh
node dist/cli.js code-create /absolute/path/to/brief.json
node dist/cli.js code-run <job-id>
node dist/cli.js code-show <job-id>
node dist/cli.js code-export <job-id> /absolute/path/to/new-change.patch
node dist/cli.js code-accept <job-id> <artifact-id>
```

`code-export` writes a new patch file exclusively; it never overwrites a file or applies changes. Export is available for an artifact awaiting owner acceptance or already accepted. The patch is suitable for `git apply -p1` against its recorded base. If the destination repository has moved, create a new job against the new commit and rerun checks/review. Acceptance only records the decision and closes the board task; it does not commit, push, open a PR, merge or deploy. Neither worker can accept work or change the test command, provider selection or file scope.

Set `COS_PHO_PROVIDER` / `COS_PHO_MODEL` and `COS_POPO_PROVIDER` / `COS_POPO_MODEL` to select models separately, or inherit the service defaults. Use `codex-cli` and `claude-cli` for subscription-backed workers, or the explicitly enabled API adapters. Hermes is not required.

### Execution boundary and limits

On Linux, Sam requires `/usr/bin/bwrap`, `/usr/bin/prlimit`, working unprivileged user namespaces, `/usr/bin/git` for snapshots/export, and Node 24+. It mounts the selected source read-only, exposes system binaries/libraries and the running Node executable, clears the environment, and isolates network/user/PID namespaces. Host homes, provider credentials, Docker sockets and repository metadata are not mounted. A fresh 64 MB temporary filesystem is writable. No package download or installation occurs. There is no unsandboxed fallback if these facilities are unavailable.

Each check has a 30-second wall-clock deadline, 64 KB combined output cap, and per-process CPU/file-size/descriptor limits. Timeout/output exhaustion kills the sandbox process group; the private host staging directory is then removed. This is not a VM or a memory/process-count cgroup: it is intended for owner-selected project code, not hostile multi-tenant workloads. Projects needing packages, network services, browser tests or stronger resource containment need a separately provisioned profile; they are not silently run on the host.

The artifact hash binds the base commit, selected original files, replacement content, owner criteria and test command. Tests and Popo's review name that hash. State transitions and board/run records use the same SQLite database. Claims exclude concurrent workers, and expired leases block late results. One job permits one bounded attempt (six model turns per specialist); failures and interruptions require inspection and a new job. There is no automatic retry or mid-stage resume. Evidence already saved remains inspectable. The live subscription pilot is recorded in `SUBSCRIPTION-PILOT.md`.

The Linux integration test exercises real Bubblewrap execution. On systems without the required namespace support it skips by default; set `MAXBOT_REQUIRE_SANDBOX=1` to require that test and fail on an unavailable sandbox. All model tests use fixtures.

### Readiness and offline pilot

Docker group membership, a Docker socket and sudo are not needed by these workers. Keep them unavailable to the team. This does not change the host owner's existing account privileges.

Run `node dist/cli.js code-doctor` before configuring a live task. It executes a real sandbox probe for source-write, host-home, Docker-socket, environment and network isolation, then checks Pho/Popo provider configuration locally. It prints no credentials, makes no provider request, and exits nonzero when the sandbox or either worker configuration is unavailable. A configured provider is not proof of a valid API key, model access or account credit. `code-run` also checks the sandbox before initializing workers or making model requests; it never falls back to host execution.

For a repeatable end-to-end check without API credentials:

```sh
node dist/cli.js code-pilot /absolute/path/to/new-pilot-directory
```

The pilot uses clearly labeled scripted Pho/Popo fixtures with the real SQLite workflow and Bubblewrap test runner. It creates a temporary committed addition fixture, proposes a correction, runs positive/mixed-sign regression checks, saves the fixture review, exports an applicable patch, and verifies the original source remains unchanged. It leaves the job `awaiting_owner`, never accepted. The destination must not already exist. Inspect `report.json`, `change.patch`, and the `state/` database; the temporary source repository is removed after execution. This validates orchestration and execution, not live-model quality. Set `DATA_DIR` to the pilot's `state/` directory to inspect its job through `code-show`.


## Phase 5: existing subscriptions

Supported subscription providers are `codex-cli` and `claude-cli`. The host runs a new CLI session for each proposal, carrying the task transcript explicitly. The CLI returns a structured envelope; the existing core still validates tool names/arguments and executes allowed host tools. Coding workers still only have `submit_handoff`. Source editing, tests, reviews and owner acceptance remain host-controlled.

Codex launches in read-only mode with user config/rules ignored, ChatGPT-only login enforced, user instructions omitted, and shell, apps, plugins, hooks, browser, computer, image and delegation features disabled. Claude uses safe/restricted mode, an empty built-in tool list, an empty strict MCP configuration, no custom commands/settings sources, no session persistence and denied interactive permission prompts. A private empty working directory prevents project configuration discovery. API keys and auth/provider override variables are excluded from child environments. These controls do not revoke the owner's host permissions or alter centrally managed vendor policy. The CLI itself is a trusted account client with network access, not an untrusted process inside Sam's offline sandbox.

Each CLI invocation has a 90-second deadline and a 2 MB stdout/stderr cap. Diagnostics are discarded to avoid persisting account details or reasoning. Only the public structured response is consumed. Temporary prompt/schema/output workspaces are removed. Vendor clients may maintain their own login/cache/telemetry data; ephemeral flags are not a claim of zero vendor retention. Unsupported CLI flags or non-subscription authentication block startup. Version changes must be revalidated (pilot used Codex 0.174.0 and Claude Code 2.1.332).

```sh
export COS_PROVIDER=codex-cli
export COS_POPO_PROVIDER=claude-cli
export COS_ALLOW_API_BILLING=0
node dist/cli.js code-doctor
node dist/cli.js code-pilot-live /absolute/path/to/new-live-pilot-directory
```

This uses existing official CLI sign-ins without reading or exporting their token stores. The live pilot is a small arithmetic fixture, never private production code, and leaves the patch awaiting owner acceptance. Subscription quotas, model availability and account-level extra-usage billing settings remain in effect. Maxbot does not bypass limits, rotate accounts or fall back to API billing. Expired login or quota errors block the job for inspection.

Gemini CLI is not installed on the implementation host and is not yet a supported Maxbot adapter. A Google web subscription alone is not an authenticated CLI. Adding it requires an eligible official Google CLI login and independently validated tool/configuration restrictions. Do not use Google API credentials or a different provider as a silent substitute.

The Render blueprint remains a legacy API deployment profile and now sets `COS_ALLOW_API_BILLING=0`; it will not make model calls until an owner explicitly opts into API billing or provisions a supported subscription CLI host. No deployment or external account settings were changed.

References: [Codex noninteractive mode](https://developers.openai.com/codex/noninteractive/), [Codex configuration](https://developers.openai.com/codex/config-reference/), [Claude CLI reference](https://code.claude.com/docs/en/cli-reference), [Gemini authentication](https://geminicli.com/docs/get-started/authentication/).

## Ted coordination

Ted now has a persisted dispatch queue, owner-registered coding scopes and deterministic evidence briefs. See [COORDINATOR.md](COORDINATOR.md). A separate opt-in worker executes queued work; it does not expand Ted's permissions or replace owner acceptance. No coordinator service deployment has been performed.
