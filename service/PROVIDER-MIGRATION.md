# Provider-independent runtime: phases 1–3

Implemented in this change:

- `src/core/runtime.ts`: provider-neutral tool dispatch, argument validation, sequential execution, bounded turns, and explicit completion states.
- `src/providers/`: Anthropic Messages and OpenAI Responses adapters. Only the selected adapter is initialized. No automatic cross-provider fallback.
- `src/core/store.ts`: SQLite tasks, recent conversations and run records, shared by local clients and independent of Claude Code.
- `src/core/run.ts`: durable run status, step checkpoints, per-task exclusion and interrupted-run detection.
- `src/cli.ts`: local owner interface without Claude Code, Hermes, Twilio credentials, a web server or scheduled jobs.

The service preserves its existing capabilities: board operations, GitHub/site reads and contacting the owner. All proposed model calls pass through the same host dispatcher. Unknown tools and invalid arguments are rejected. This is not a migration of the Claude mod's specialist permissions or approval system.

## Configure

Requires Node 24 or later. In `service/`, run `npm ci --ignore-scripts` and `npm run build`.

Set `COS_PROVIDER=openai`, `COS_MODEL` to a model available to your account, and `OPENAI_API_KEY` through your host's secret configuration. No Anthropic credential is required for that path. For Anthropic, set `COS_PROVIDER=anthropic`, `COS_MODEL`, and `ANTHROPIC_API_KEY`. Omitting the provider retains the previous Anthropic default. Changing the provider is explicit and requires a matching model; credentials and data are never silently sent to a fallback provider.

These are API adapters, not Codex or Claude Code subscription/CLI adapters. API usage is separately billed. Provider-native continuation data is held in memory for one turn. OpenAI requests use `store: false` and preserve opaque reasoning continuation items locally; this does not make claims about provider-wide retention policy.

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

Next: define a host-authenticated task/approval API, adapt the mod to it, migrate lessons and role policies with provenance, and extend the scoped document workers below to isolated coding/test runners. Then add a provider-independent UI. No new network control endpoint or broader worker permissions are introduced by this change.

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

Ted can queue work with `workflow_create` and inspect it with `workflow_status`. Queuing does not start a worker; the owner invokes `workflow-run`. Neither Ted nor a worker has an acceptance tool. Normal board updates and generic task runners refuse workflow-managed tasks so they cannot bypass the review state machine.

Review blocks, provider failures, missing handoffs, refusals, budget exhaustion and expired leases leave a visible blocked workflow. Inspect it, then explicitly use `workflow-retry <id>` followed by `workflow-run <id>`. A blocked review restarts at the draft stage and retains earlier artifacts/reviews. A new draft has a new ID and invalidates the previous review. A workflow has at most nine stage attempts, each with at most six model turns. No automatic retry or provider fallback occurs. Successful stage handoffs commit with their run and board state in one transaction; after restart, execution continues from the next unfinished stage.

Optional host configuration for each logical role:

- `COS_PLANNER_PROVIDER` / `COS_PLANNER_MODEL`
- `COS_WRITER_PROVIDER` / `COS_WRITER_MODEL`
- `COS_REVIEWER_PROVIDER` / `COS_REVIEWER_MODEL`

Absent overrides inherit the service selection. Switching a role to OpenAI requires its matching model when the service uses Anthropic; it never inherits a Claude model name. A reviewer can use a different provider, but that is not required and is never selected automatically. Handoff text cannot change provider selection, permissions or acceptance criteria.

Remaining work: shared lessons and permission/approval migration from the Claude mod; a remote authenticated worker interface; actual coding/test workers with isolated workspaces; and a dashboard. Current workers only produce and review supplied-context text. No live-provider run or production deployment has been performed by this implementation.
