# Team continuity

Maxbot's active identity store is the durable source for migrated agent context. A host session needs to refresh that context explicitly; a role-loading prompt alone does not retrieve private memories. The portable public package remains separate from private exports.

## Refresh at task intake

From `service/`, after building, with the intended DATA_DIR selected:

```sh
node dist/cli.js identity-context ted /private/new-ted-context.json
```

Use the relevant agent name (`sam`, `jessy`, etc.) for a specialist. The command writes a new mode-0600 file containing only that agent's currently active context. Existing files are not overwritten. The revision identifies the context content; generatedAt records export time, not the freshness of every historical fact. Output reports omitted records. Hashes detect changes, not publisher identity.

Give the snapshot privately to the authorized host, and require it to report the revision it actually read. Refresh before taking a task or reporting progress. An export is not proof of delivery, durable receiver memory, or scheduled synchronization. Keep private snapshots out of public Git repositories and public package bundles.

## Work ownership

Before starting work, identify the task ID and the session coordinating it. Attach results to that existing task. A context export does not transfer ownership, renew permissions, resume old tasks or create a cross-host lock. The current Maxbot dispatch leases only cover work routed through its queue; external T3/Hermes sessions must reconcile ownership explicitly until an integrated bridge is verified. Preserve project release rules, including FloorTest Desk.

Use current repository/CI evidence for code status. Historical memory remains attributed historical evidence. Update a dated project-status memory through the existing owner identity import/activation flow after verification; refreshing a snapshot cannot discover new GitHub changes on its own.

## Current migration evidence

On 17 December 2026, the owner authorized activating 11 previously staged, reviewed packages: 20 historical summaries and Ted's reconciled role. Their checksums matched the staged receipts. Active rows increased from 106 to 126 with agent separation, zero context omissions and an exact restore verified. A current Maxbot status/protocol was then added to all 15 existing canonical contexts. Private receipts, database backup and scoped exports are in the local ignored migration-activation directory.

This does not establish exhaustive history/skill migration or that Hermes received the data. Unreviewed historical messages remain archived and unexported skill assets remain missing. Hermes delivery uses the owner-approved gate; an acknowledgment is needed before reporting that host synced. Other hosts likewise require a supported reader and an actual acknowledgment. No recurring service or automatic cross-host synchronization has been enabled by this change.

## Current-state feed and receiver receipts

The local trusted-host CLI now provides:

```sh
node dist/cli.js sync-read t3 ted
node dist/cli.js sync-read t3 ted <previous-revision>
node dist/cli.js sync-ack t3 ted <received-revision>
node dist/cli.js sync-status
```

`sync-read` emits private JSON directly to the calling client. It reads current activated identity plus local unfinished task-index metadata from one database transaction. Ted sees the local task index; specialists see only tasks assigned to their canonical agent and only their own identity records. No raw logs, other agents' memories or remote session contents are included. At most 200 tasks are returned, with an omission count; the existing context limit also reports omissions. Task-index state is not an independent workflow or deployment check.

A matching previous revision returns `changed: false` and no payload. A changed revision returns a complete replacement snapshot within those bounds, so completed/reassigned tasks disappear from that receiver's view. Export timestamps are separate from content revisions. This does not discover new remote project facts: verified project-status updates must still enter Maxbot through an authorized integration.

Reading records delivery, not acknowledgment. A receiver calls `sync-ack` only after accepting that revision. Undelivered or no-longer-current revisions are rejected. `sync-status` reports receipts for known readers; absent hosts have never registered and are not implied synced. Acknowledgments are client reports, not proof of model understanding or durable memory writes.

These commands are a local interface for a trusted host adapter, not an authenticated public API. A remote adapter must bind permitted host and agent identities to its authenticated connection and must not expose caller-selectable arbitrary agent context. No listener, shared mount, scheduled job or remote connection is enabled by this module. The receiving Ted host must be identified before wiring its refresh-at-intake or supported background mechanism. Do not use the text-only Ted gate for persistence.
