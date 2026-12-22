# Ted as delivery coordinator

**Scope:** this document describes the standalone Maxbot prototype coordinator. Maxwell's established Ted and team live on Hermes; their identities, memory, skills and live task state have not been migrated here. See [Hermes continuity requirements](HERMES-CONTINUITY.md) before treating the prototype as a production replacement.

Ted now has executable coordination tools, not just roster instructions:

- `team_brief`: saved task state, dispatch state, exact artifact IDs, test/review outcomes, blockers and owner decisions.
- `project_list`: coding scopes registered locally by the owner.
- `coding_create`: translates a request into a job with acceptance criteria, using a registered scope.
- `workflow_create`: supplied-context plan/draft/review work.
- `team_dispatch`: queues one coding or document target for the separate worker. Repeated dispatches return the existing record.
- `coding_status` and `workflow_status`: inspect the underlying evidence.

Ted cannot register projects, select arbitrary paths or test commands, accept artifacts, apply patches, publish, merge or deploy. Assigning a task to Ama or another unmigrated specialist still does not execute that specialist. The prompt now distinguishes those assignments from runnable workflows and removes claims of unavailable shell, GitHub-write, email and calendar tools.

## Owner setup for coding

Create an owner-controlled project JSON file:

```json
{
  "id": "demo",
  "repo": "/absolute/path/to/project",
  "files": ["sum.cjs", "sum.test.cjs"],
  "editable": ["sum.cjs"],
  "testArgv": ["node", "sum.test.cjs"]
}
```

From `service/`, use the same absolute `DATA_DIR` for all processes:

```sh
node dist/cli.js project-register /absolute/path/to/project.json
node dist/cli.js ask "Fix addition in demo, keep the interface and existing tests, and dispatch the work."
node dist/cli.js team-brief
node dist/cli.js team-work
node dist/cli.js team-brief
```

Registration validates the selected committed files and stores the scope in SQLite. Ted supplies only project ID, title, request and acceptance criteria; source is pinned from the current commit when a job is created. The worker rechecks that the saved job still matches the registered scope before execution. Changing a registration blocks older queued jobs with different scopes. Existing manually created coding jobs without a project registration must use their original owner `code-run` path; Ted cannot dispatch them.

`team-work` processes at most one queued job. It uses the configured subscription workers and existing model-turn/test limits. Code jobs still require Bubblewrap readiness. Document jobs use their existing three-stage pipeline. Registered coding jobs also pass the peer loop below before export or acceptance. After delivery, use `code-show` or `workflow-show` to inspect the exact artifact and evidence. Only the existing owner acceptance commands can close those tasks; acceptance is not shipping.

## Optional continuous worker

On a deliberately provisioned service host, set `COS_TEAM_WORKER=1` before starting the service. The worker checks the queue every 15 seconds, separately from Ted's replies, so a long build does not hold open a phone/webhook response. It is off by default. `COS_TEAM_WORKER_MAX_JOBS` defaults to five dispatches per service process lifetime and must be 1–20. Reaching the budget leaves additional work queued for owner action. This is a per-process operational bound, not a lifetime subscription quota.

The local database permits one active dispatch across clients and at most 20 queued/running entries. Claims heartbeat every 30 seconds and expire after two minutes. Expired dispatches are blocked, never replayed. Existing target run leases also reject late worker results. A failed, blocked or interrupted dispatch stays visible and cannot be automatically requeued for the same target. Inspect it and explicitly create new work or use the owner's existing recovery commands. Configuration errors are recorded generically; raw provider errors are not copied into briefs.

For a standalone worker without the phone server or scheduled check-ins, run `node dist/cli.js team-worker 1` with the same `DATA_DIR`. It starts immediately, checks for later arrivals every 15 seconds and exits after its one-job budget. SIGINT/SIGTERM stops new claims and drains the active job before closing the database. This is a foreground process suitable for an owner-managed supervisor, not an installed system service.

## Automatic completion notifications

Dispatch completion or blockage atomically creates one durable local notification, keyed by dispatch ID. It snapshots the exact artifact, tests, review, peer discussion and owner-acceptance state. Read it with `node dist/cli.js team-notifications`. Existing terminal dispatches from before this feature are not backfilled.

To deliver to an owner-approved T3 conversation, set `COS_T3_NOTIFICATION_THREAD` to its UUID before starting the worker. `COS_T3_CLI` optionally selects an absolute installed CLI path; its Forza default is `/home/maxwell/.local/bin/t3`. The host uses `t3 thread send` with the report on stdin. Models cannot choose the recipient or executable. No SMS or other external channel is enabled by this setting. Without a destination, notifications stay local.

The worker drains pending notifications on startup and after work. It persists a delivery claim before sending, so concurrent workers and restarts cannot blindly send duplicates. Successful CLI acceptance records `sent`; this means T3 accepted the message, not that a human read it or a follow-up model completed. An error records `uncertain`; a crash during delivery can leave `sending`. Neither is retried automatically because the remote message may already exist. Inspect the destination and local evidence before any manual recovery. This favors avoiding duplicates over guaranteed delivery during ambiguous failures. Pending notifications retain their completion-time snapshot even if the owner later accepts the artifact.

T3 may queue a message as the thread's next turn. Client ownership conflicts can prevent that follow-up turn even when the message itself is saved. Delivery into a conversation and successful agent continuation must be verified separately.

No permanent worker service was enabled or deployed as part of this implementation. Tests cover Ted's validated dispatch tool calls, queue deduplication, multi-client claims, interruption, scope changes, queue bounds, failed execution and the owner-acceptance boundary. A live Codex/Claude peer-loop pilot validates dispatch through first-round approval on a small Node fixture; see [PEER-LOOP-PILOT.md](PEER-LOOP-PILOT.md). A subsequent [conversational intake pilot](INTAKE-PILOT.md) validates one request becoming one scoped dispatch, followed by an evidence-grounded final report. The [background pilot](BACKGROUND-PILOT.md) then validates automatic pickup by a separate bounded worker, local notification persistence and delivery into the selected T3 conversation. T3's follow-up agent run encountered a competing-client conflict. Rework and unresolved dissent remain fixture-validated; unattended long-running operation remains unvalidated.

The brief reports local saved evidence, not freshly fetched GitHub/site facts. It exposes no new network endpoint. Existing phone authentication remains unchanged, and subscription quotas still apply.


## Challenge and improvement loop

For owner-registered coding jobs, an initial Pho/Sam/Popo build is a candidate, not the final result. Five fresh role sessions assess the exact candidate and recorded tests/security review:

1. Planner checks the original idea, acceptance criteria and unnecessary scope.
2. Designer checks interface/API design, consistency, usability and visible edge cases.
3. Pho independently challenges implementation and maintainability.
4. Tester challenges regression coverage and distinguishes executed checks from proposed checks.
5. Popo challenges defensive security assumptions and prior review evidence.

Each publishes an artifact-bound verdict, concrete evidence, a proposed improvement and a response to the available discussion. Later reviewers see earlier critiques. A separate Ted session adjudicates the proposals against the owner's criteria. Contributions, provider/model identities and Ted's decision persist on the dispatch; `team-brief` includes them. These are public review reports, not private reasoning transcripts.

Any unresolved `revise` verdict, failed test run or blocking security review prevents approval. Ted cannot waive it. One automatic rework is allowed: the previous artifact/test/review bundle is retained, the objections become advisory input to a fresh build, Sam/Popo run again, and all five peers plus Ted reassess with the full prior discussion. Original source scope, test command and owner criteria stay unchanged. After two candidate reviews, unresolved disagreement blocks for the owner's decision instead of producing an endless debate.

A coding job with a project registration cannot be accepted or exported until its peer gate approves the exact current artifact. A pending peer gate appears as `peer_review` in the brief, not as an owner-ready deliverable. Interrupted peer sessions leave the gate closed. Manual code jobs and document workflows retain their existing review paths; this expanded loop currently applies to registered coding jobs only.

Each peer/adjudicator session has at most three model turns; at most twelve such sessions occur across two rounds, in addition to at most two build/test/security cycles. Execution is sequential to bound resource use. More critique consumes more subscription allowance. There is no claim that agreement proves the globally best idea, factual correctness, or visual design quality: this Node profile does not run a browser or inspect screenshots.

Role models use the existing host override convention: `COS_PLANNER_PROVIDER`, `COS_DESIGNER_PROVIDER`, `COS_PHO_PROVIDER`, `COS_TESTER_PROVIDER`, `COS_POPO_PROVIDER`, `COS_TED_PROVIDER`, and their matching `_MODEL` variables. Omitted values inherit the configured subscription provider. Ted's normal coordinator conversation uses `COS_PROVIDER`; `COS_TED_PROVIDER` selects the separate adjudication session. No automatic cross-provider fallback occurs.

## Goal and acceptance evidence in the brief

Each coding task now includes a `contract`: its saved goal, editable file scope, test command, each acceptance criterion and matching reviewer evidence, and explicit evidence gaps. `readyForOwnerAcceptance` requires passing current-artifact tests, review/security evidence, exactly one passing assessment per criterion, and current-artifact peer approval for registered jobs. The needs-owner queue uses that result.

The contract summarizes existing saved evidence; it does not approve a new goal, execute tests again, guarantee correctness, or authorize release. This change does not add automatic retries, a new worker, scheduling, provider fallback, memory activation or FloorTest release access. Document workflows retain their existing report.
