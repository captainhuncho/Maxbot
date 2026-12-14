# Preserve Hermes Ted and the team

## Owner clarification — 2026-12-14

Maxwell normally talks to Ted on Hermes. Ted and the team were created there, and Claude sessions also refer to that established team. The goal is to retain the capabilities Hermes gives those agents while making their infrastructure portable. The standalone Maxbot coordinator tested so far is a prototype; those tests did not migrate or exercise the live Hermes Ted.

Hermes Ted remains the established coordinator during migration. Do not activate a second production dispatcher or treat matching agent names as proof of shared identity, memory or task state. Removing a runtime dependency must not discard learned context or silently replace the team.

The first portable storage/import stage is now implemented; see [identity migration status and commands](IDENTITY-MIGRATION.md). Repository roles and available owner-context records are locally active; historical Hermes state is still awaiting an approved export.

## Capability and continuity map

| Preserve | Evidence currently available | Required migration work |
| --- | --- | --- |
| Agent identity, roles and reporting relationships | Owner confirms Hermes origin; repository has TED.md and specialist briefs | Inventory actual Hermes profiles and reconcile differences with repository/Claude briefs. Keep stable agent identities separate from model selection. |
| Personal memory and project context | Hermes documents persistent memory; Maxbot service has logs and run records, not a migrated Hermes memory store | Obtain an approved export; preserve source, ownership and dates. Separate agent-private context from shared project facts. Test recall on known tasks. |
| Skills and learned procedures | Hermes documents reusable skills; Claude mod has role skill lists and approved lessons | Inventory installed/custom skills and lessons, retain provenance and approval state, and adapt portable content. Host-specific tool references need validation. A skill must not expand permissions. |
| Task board, delegation and handoffs | Prototype has durable scoped workflows and peer review; Claude mod has a separate board and handback hooks | Map existing task IDs, owners, statuses and open commitments. Decide one authoritative task ledger and one dispatcher per task before connecting hosts. |
| Tools and integrations | Prototype supports a limited set; live Hermes tool configuration is unverified | Inventory tool names and purposes without exporting credentials. Rebind approved tools through host adapters with equivalent restrictions. |
| Conversation continuity, schedules and notifications | Prototype local/T3 notifications validated; live Hermes channels and schedules not inventoried | Preserve the channels Maxwell uses, thread/session relationships and scheduled commitments. Avoid duplicate reminders and dispatches during transition. |
| Permissions, owner decisions and accountability | Repository/mod includes enforced rules; prototype has exact-artifact acceptance | Compare effective Hermes and Claude permissions; retain the stricter agreed boundaries. Do not convert historical messages or agent summaries into new owner authorization. |
| Model flexibility | Existing Codex/Claude subscription runners validated; Gemini unintegrated | Keep agent identity, memory and tasks outside the model adapter. Validate each supported provider independently. |

These are migration requirements, not claims that the installed Hermes configuration has been inspected or that parity is complete.

## Revised order of work

1. Obtain a read-only inventory from established Hermes Ted: agents, active work, memory locations/formats, skills, lessons, tools, schedules, channels and approval rules. No secrets or credential export.
2. Reconcile that inventory with repository briefs and the Claude mod. Identify which records are authoritative and where references merely point back to Hermes Ted.
3. Build versioned import/adaptation paths for profiles, approved lessons, memory and tasks, retaining originals and a rollback path. Avoid parallel writers to live agent memory.
4. Let the established coordinator hand a bounded task to the new execution runtime through an explicitly authorized integration. Match task IDs and return evidence without creating a competing coordinator.
5. Demonstrate capability parity on real existing workflows, including project typecheck/lint/regressions, before moving any production capability away from Hermes.

The blocked notification-formatting trial remains blocked. Its useful finding carries forward: host integration failures must enter review and repair context, rather than remain separate from the team's scoped test results.

## Inventory request draft — not sent

“Maxwell wants to preserve the existing Hermes Ted and team while making their runtime portable. Please provide a read-only inventory: agent identities/roles; authoritative task board and open commitments; memory/skills/approved-lesson formats and safe export options; tool capabilities and restrictions (no credentials); schedules; messaging channels; and owner-approval rules. Distinguish configured capabilities from ones verified working. Do not change settings, dispatch work, migrate data or send messages.”

On this host, requests to established Ted must use `/usr/local/bin/ted-ask`. Queued requests are not delivered until Maxwell approves them through the gate. This document does not send a request, inspect protected Ted storage or authorize migration.

## Sources and limits

- Owner clarification in this conversation establishes which Ted is used in practice.
- Repository: README.md, TED.md, mod/hooks/skills.ts, service/PROVIDER-MIGRATION.md and the retained trial evidence.
- [Official Hermes documentation](https://hermesagent.com/docs), [persistent memory](https://hermesagent.com/docs/user-guide/features/memory), and [skills](https://hermesagent.com/docs/user-guide/features/skills), consulted 2026-12-14. These describe upstream capabilities, not proof of the installed version or configuration.
