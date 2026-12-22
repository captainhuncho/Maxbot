# Ted's live task-status receiver

These scripts are the Forza deployment of the Hermes two-way task sync. Paths such as `/srv/ted/.hermes` and the `maxwell` and `ted` service accounts are specific to that host. The `install-progress-pilot.sh`, `apply-showcase-pilot.py`, `read-showcase-outbox.py` and `maxbot-ted-progress-pilot.*` files are the retired one-task pilot, kept as a record.

This receiver reads a projection of the Maxbot task table. It accepts only the Ted profile at /opt/data/profiles/ted and reads the task-status.json file in its plugin directory. It has no task tools, network listener, or dependency on the Maxbot database inside Hermes.

Forza's owner-approved installer enables the plugin in Ted's existing configuration and installs a one-minute systemd timer. The service reads the Maxbot database as Maxwell in read-only mode. Its writer runs as Ted and replaces the snapshot atomically. Hermes uses its existing data mount. No Docker socket access is required for publishing. Invalid, oversized or stale snapshots are ignored.

Validate in a fresh normal Ted Desktop session by asking for the live revision and visible task count. Compare the reply with the publisher output. A file write alone does not establish receipt. Verify a changed revision after an authorized task change. To roll back, disable the plugin for Ted and stop the maxbot-ted-feed.timer unit.

## Progress updates from Ted

apply-progress.py is the Maxbot-side handler for a proposed return channel. It checks the exact prior state and task timestamp inside a database transaction. It accepts only todo → doing, doing → waiting, and waiting → doing on existing Ted-owned tasks outside the workflow engine. It cannot mark a task done or change ownership, task content, or approval.

Connect this handler only to an authenticated Ted-only event source. Use explicit progress events after work actually starts, pauses, or resumes. The existing polling publisher will then carry the accepted state back to Desktop. Never infer a transition from chat prose. The general bridge below connects this handler on Forza; the feed publisher itself stays read-only.

## General Ted progress bridge

install-progress.sh replaces the task #1 pilot with maxbot_report_task_progress and enables a systemd timer. The agent queues one event at a time. The host claims and validates it before writing task state, then clears the mailbox so another event can be submitted. The tool reports queued delivery and the next feed confirms application.

The publisher includes a task version only for standalone tasks assigned to Ted in the current 50-entry feed. The importer rechecks ownership, workflow membership, version, and state in one transaction. Ted can report doing or waiting. Workflow-managed tasks use their own transition rules and owner acceptance. The bridge has no completion, reassignment, or publishing operation. Tasks omitted from the bounded feed cannot be updated from this tool.
