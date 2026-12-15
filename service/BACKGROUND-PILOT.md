# Automatic worker and notifications — 2026-12-14

One live request was picked up by an already-running, separate Maxbot worker process, completed through the full coding peer loop, and automatically delivered as one notification to the owner's selected T3 conversation. Its durable local inbox copy remains available through `team-notifications`. No manual worker invocation or final-report prompt was used after intake.

## Observed results

- Worker: `node dist/cli.js team-worker 1`, launched before conversational intake, using the normal 15-second polling interval and a one-job budget.
- Exactly one task and one dispatch were created.
- Coding job: `0abd1523-2cdc-4cf0-babb-77a787ae29c0`.
- Dispatch/notification ID: `0c46b067-5a1f-47de-9771-5d1573999a3c`.
- Artifact: `b714586f4ed6e2ade64740ebcb43bcdf87923043337f1be58f27c603fbcb1f61`.
- Eight clamp tests passed in Bubblewrap, exit code 0. Security review and all five peer reviews plus Ted's adjudication passed on the first candidate.
- Dispatch completed; artifact remains `awaiting_owner`. No acceptance, merge or deployment occurred.
- One local notification was atomically persisted with the completed dispatch. It contains the completion-time artifact, test result, reviews, peer discussion and pending-owner-acceptance statement.
- The worker automatically sent that notification using the supported T3 CLI. Delivery was recorded at 09:58:09 UTC.
- Reading the destination afterward confirmed exactly one matching notification among its latest 30 messages, including the exact artifact ID.
- A new store client ran the notification drain again: zero sends, with the original notification still present locally.
- Codex and Claude Code used existing subscriptions. No Docker, sudo or API-key fallback was used.

## Two distinct outcomes

Local persistence and delivery into the selected T3 conversation succeeded. T3's attempted follow-up agent run failed because the conversation was open in another Codex client. This does not erase the saved notification, but automatic agent continuation was not validated successfully. T3 requires the competing client to release the conversation before it can run that continuation. No client was forcibly closed.

## Harness caveat

The intake harness inherited a queued-state assertion from the earlier manual-worker pilot. The automatic worker claimed the job before the intake answer finished, so that assertion failed. Cleanup requested graceful shutdown; the worker drained the already-active job, completed peer review and sent its notification before exiting. The saved database and T3 message independently establish those outcomes. No duplicate job or replacement live run was submitted.

The harness also removed the temporary source repository during cleanup. This run therefore does not establish an original-source-unchanged or patch-application check; those were verified in the earlier intake pilot. The assertion was corrected for future runs. This validates bounded automatic pickup, graceful draining and notifications, not unattended long-running service reliability or deployment.

## Automated checks and retained evidence

All 54 service tests passed with `MAXBOT_REQUIRE_SANDBOX=1`, with no skips. Typecheck, lint and build passed. Worker tests cover later-arriving work, overlapping ticks, the job budget, graceful shutdown, pending notification recovery, failed jobs, expired claims, concurrent delivery attempts, failed delivery and restart after an ambiguous send.

Local ignored evidence is retained under `service/data/background-pilot-1797242148078/`: `request.txt`, `intake.txt`, public structured `tool-trace.json`, SQLite state, `report.json`, `notification.json`, `discussion.json` and `t3-delivery-check.json`. The latter records destination verification and the client-conflict error without copying unrelated conversation history.
