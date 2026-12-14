# Maxbot standalone service and CLI

An always-on AI chief of staff with subscription-backed Codex/Claude CLI adapters and opt-in API adapters, a shared local task store, and phone or command-line access. Requires Node 24+.

See [provider migration](PROVIDER-MIGRATION.md) for configuration, standalone CLI commands, storage migration and remaining work. The Claude mod is not yet connected to this shared store.

- **Text it** at its Twilio number: it answers, updates the task board, follows up.
- **Call it**: a two-way spoken conversation.
- **It reaches you**: 06:42 brief and 17:43 wrap by text, hourly nudges when something is overdue, and a phone call when something is urgent (never 21:00 to 07:00 unless you say it's an emergency).
- **Safe by default**: it only answers your phone number, checks every webhook is really from Twilio, and never sends email, accepts meetings or spends money without your yes.

## Subscription setup (local host)

Sign in through the official Codex or Claude Code CLI, then set `COS_PROVIDER=codex-cli` or `claude-cli`. API billing is disabled by default. Optional `COS_POPO_PROVIDER=claude-cli` gives Codex-built patches an independent Claude review. Run `npm run ted -- code-doctor`, then `npm run ted -- code-pilot-live /absolute/path/to/new-directory`. See [subscription details](PROVIDER-MIGRATION.md#phase-5-existing-subscriptions) and [live pilot evidence](SUBSCRIPTION-PILOT.md). No Docker or sudo access is required.

## Phone/API deployment setup

1. Twilio: create an account, buy a phone number with Voice and SMS.
2. For the legacy API deployment profile only, explicitly enable `COS_ALLOW_API_BILLING=1` before model use. This is separately billed and is not the subscription setup. Deploy to Render with `render.yaml` (Blueprint). Fill in the secret env vars in the Render dashboard: `COS_PROVIDER`, `COS_MODEL`, the selected provider key (`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `OWNER_PHONE` (yours, in +1... form) and `PUBLIC_URL` (the Render URL).
3. In Twilio, on the number: set "A message comes in" to `POST {PUBLIC_URL}/sms` and "A call comes in" to `POST {PUBLIC_URL}/voice`.
4. Text it "hi".

## Local development

```
cp .env.example .env   # fill it in
npm install
npm run dev
```

Schedules are set by `MORNING_BRIEF_CRON` and `EVENING_WRAP_CRON` in `TIMEZONE`.

## Specialist document workflow

Use `npm run ted -- workflow-create <title> <context> <criterion>...`, then `workflow-run <id>`. Planner, writer and reviewer use independently configurable providers. The reviewed draft waits for `workflow-accept <id> <artifact-id>` from the local owner; no publishing occurs. See [phase 3](PROVIDER-MIGRATION.md#phase-3-scoped-specialists-and-durable-handoffs) for limits and recovery. Ted can queue, dispatch and inspect these workflows; a separate team worker executes persisted dispatches.

## Next

- Gmail and Calendar access (Google OAuth) so briefs include your inbox and schedule.
- Isolated coding/test workers, shared lessons and approvals, and a provider-independent dashboard.

Scoped coding jobs now support **Pho edits → Sam sandbox checks → Popo review → owner acceptance**, with patch export and no writes to the source repository. See [phase 4](PROVIDER-MIGRATION.md#phase-4-pho--sam--popo--owner) for the owner brief, Linux requirements, supported Node profile and limitations.

## Ted coordination

Ted now turns requests into scoped jobs, dispatches them through a durable queue, and reports evidence and owner decisions. See [coordinator setup](COORDINATOR.md) for owner-controlled project registration, `team-brief`, `team-work`, and the optional bounded continuous worker. Acceptance and shipping remain owner operations.
