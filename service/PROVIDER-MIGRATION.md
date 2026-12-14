# Provider-independent runtime: phases 1 and 2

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

Only tasks owned by `chief` or `ted` can run through this initial CLI. It does not pretend to execute Pho or other specialists. A successful run stores its answer and leaves the task `waiting` for review, not `done`. The CLI is a local owner interface protected by host filesystem access, not a remote authentication API.

## Storage migration and recovery

On first startup, `DATA_DIR/maxbot.sqlite` imports tasks and the last 200 conversation entries from `cos.json`. The original file is unchanged. Import and its completion marker are transactional; a malformed legacy file stops startup rather than silently resetting the board. Later startups use SQLite, not the old JSON file. The database contains private conversation text and output; keep `DATA_DIR` private. Database permissions are set to owner read/write. Run records are retained until an owner-defined retention policy is added.

Back up `DATA_DIR` before deployment. For a consistent filesystem backup, stop the service and any CLI writers, then back up the directory including SQLite WAL files. Rolling back the code to the old JSON service does not export newer SQLite changes; the old JSON is a pre-migration snapshot, not a live mirror.

Task claims are transactional across clients using the same local database. Runs have a two-minute lease refreshed at model/tool boundaries. Reading runs or claiming work marks expired runs `interrupted`; the task waits for review. No side-effecting action is automatically replayed. Review the saved record and external effects before explicitly starting a new run. This detects interruption; it does not resume a model halfway through a turn. Do not put SQLite on a network filesystem or run separate hosts with independent copies and expect shared state.

## Remaining phases

The existing Claude mod remains unchanged and keeps its own store, UI, lessons and approval hooks. It has not yet been connected to this database. The full team is therefore not yet independent of Claude.

Next: define a host-authenticated task/approval API, adapt the mod to it, migrate lessons and role policies with provenance, and introduce scoped specialist runners and evidence-based review transitions. Then add a provider-independent UI. No new network control endpoint or broader worker permissions are introduced by this change.

## Verification

Offline SDK transport tests cover both providers' tool round trips; runtime tests cover tool validation, sequential effects, duplicate call IDs, redacted tool errors, incomplete/refused output and step limits. Storage tests cover multi-client updates, one-time legacy import, failed import recovery, duplicate claims, expired runs and durable deliverables. Live provider credentials are not needed for these tests. A live model call is still required before production rollout.
