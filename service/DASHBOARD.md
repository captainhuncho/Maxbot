# Maxbot team dashboard

A local interface for submitting scoped goals, following saved team progress, and inspecting deliverables and their evidence. It uses real SQLite state and the existing subscription-backed workers, not simulated tasks.

## Run and use

Use Node 24 or newer. From `service/`:

```sh
npm run build
npm run dashboard
```

Open `http://127.0.0.1:4317` on the host, or open port 4317 in T3's environment preview. The server binds only to loopback. For access from another device outside T3, use an authenticated SSH tunnel; do not expose the port publicly. The local process assumes trusted host users. No external analytics, fonts or scripts are loaded.

Enter a title, the goal with its supplied context, and observable success criteria. A written deliverable runs through planner, writer and reviewer. Coding goals require an owner-registered project with a fixed source/test scope. Register one using the existing `project-register` CLI and the dashboard's `DATA_DIR`; the web interface cannot widen file access or test commands.

Submission is saved and queued immediately. Repeating the same submission ID and payload reuses its target and dispatch, including after restart. A changed payload with the same ID is rejected. If queueing fails after saving, refresh and retry the same submission: the saved target remains visible. A blocked task is not silently retried.

The dashboard automatically processes at most five dispatches per process, one at a time. It keeps running as a viewer after that allowance; **Resume team** starts another five-job allowance. Each underlying job retains its existing bounded model/rework budget. The UI reports the actual worker state; closing the browser does not stop the running server. Stopping the server drains its current job and HTTP requests before closing SQLite. This is not an installed always-on service.

## Data and authority

- Default workspace: `service/data/dashboard`, separate from old service queues. Override with `DATA_DIR` deliberately.
- Default port: 4317; override with `MAXBOT_DASHBOARD_PORT`.
- The prior notification trial is read from three fixed local report files and displayed as archived evidence when available. It is not rerun or accepted.
- Goal submission authorizes scoped work, not publishing. The dashboard has no acceptance, patch application, deployment, shell, project-registration, or identity-activation endpoint.
- Results distinguish awaiting acceptance from accepted and deployed. Evidence is saved state, not fresh GitHub or site verification.
- Notifications remain local. This dashboard does not start phone schedules or send T3/email/SMS messages.
- Existing subscription configuration is used. No billing fallback or Docker privileges are added.

The current written workflow uses supplied context. Its model sessions do not yet browse. An independent development-team researcher searched and read the sources below for this dashboard; that does not mean Maxbot's recurring worker gained autonomous research access. The research ledger remains separate from active operating instructions.

## Research that informed this interface

The research specialist independently selected and read these primary sources:

- [GOV.UK task list](https://design-system.service.gov.uk/components/task-list/): distinguish task names, state and actions. Adaptation to agent work must respect dependencies.
- [GOV.UK tags](https://design-system.service.gov.uk/components/tag/): status labels describe state; separate controls perform actions.
- [W3C status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html): announce meaningful changes without stealing focus.
- [W3C form labels](https://www.w3.org/WAI/tutorials/forms/labels/): visible labels and input associations help people understand what to enter.

These are design references, not proof of accessibility or permission to run code. The implementation uses plain text rendering for task and model content. Host/Origin checks and a per-process request token protect local state-changing routes from cross-site requests; they are not multi-user authentication.
