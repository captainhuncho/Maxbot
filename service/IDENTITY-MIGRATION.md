# Portable team identity, memory and skills

Maxbot now owns a versioned import format and local SQLite storage for role briefs, per-agent memory, procedural skill documents, skill references and lessons. The coordinator, document workers, coding workers and peer reviewers receive activated context from this store. No Hermes client, home directory or API is needed to read it. Imported context does not change host tools, approval rules or permissions.

## Migration update — 2026-12-17

The reviewed historical summaries and reconciled Ted role have now been activated locally under the owner’s current authorization. See [CONTINUITY.md](CONTINUITY.md) for the scoped context refresh command, validation and remaining host-delivery/coverage gaps. The dated baseline below describes the earlier state, not current activation counts.

## Baseline migration — 2026-12-14

The local service database at `service/data/maxbot.sqlite` contains:

| Kind | Active records | Source |
| --- | ---: | --- |
| Role brief | 13 | Committed Maxbot briefs at `de7287841ace53fe37318e09304ead5994a16a68` |
| Skill reference | 88 | Names in the committed Claude mod shortlist; procedure content unverified |
| Skill document | 1 | Existing owner-account `deep-research/SKILL.md`, for Researcher; document only, not companion files or host integrations |
| Memory | 4 | Maxwell's explicit instructions in this conversation; labelled owner context, not historical Hermes memories |
| Historical approved lesson | 0 | Awaiting actual export |

Source files were preserved. Private migration previews, the pre-import active-record snapshot, full portable export and restore evidence are under local ignored `service/data/identity-migration-1797245241277/`. These private data files are not committed to Git. The full export is mode 0600 and contains original per-record provenance. Retain it as private team data.

The export was imported into a fresh database and all records compared equal. A Bubblewrap process with networking isolated, an empty environment, no host home/Hermes mounts and no Hermes credentials loaded restored Ted role/memory and Researcher's skill document, then ran plan/draft/review to `awaiting_owner`. Its provider was a deterministic fixture, not a live LLM. This establishes local storage, restore and context delivery, not complete Hermes parity. The restored smoke-test database is separate from the active service database.

Maxwell approved live-Ted request `r_20261214T104225Z_651a1c`, but Ted could not connect to its model service and did not process the inventory. A [model-free owner-run exporter](HERMES-OWNER-EXPORT.md) is now prepared as the next path. The assistant has not read protected Ted storage or credentials. Live Hermes memories, installed custom skill contents, task history and approved lessons have not yet been exported/imported.

## Local owner commands

Use Node 24+, build the service, and use the same `DATA_DIR` for coordinator and workers. From `service/`, it defaults to `./data`:

```sh
node dist/cli.js identity-seed /absolute/path/to/Maxbot
node dist/cli.js identity-import /private/path/team-bundle.json
node dist/cli.js identity-preview <package-hash>
node dist/cli.js identity-show <package-hash>
node dist/cli.js identity-activate <reviewed-package-hash>
node dist/cli.js identity-list
node dist/cli.js identity-export /private/path/new-team-export.json
```

Seed and import only stage immutable, checksummed packages. Preview lists provenance, source approval claims and conflicts without dumping content. Show displays private record contents for local review. Activation is a separate local owner operation; agents have no activation/import tool. Model or export claims of prior approval are not sufficient to activate a package.

Activation merges eligible records by canonical agent, kind and record ID. It does not delete absent records, reset the database or import grants of authority. Pending/rejected records are retained in the staged package and excluded from activation; lessons additionally require a source-approved status plus this local activation. No historical approval is inferred from a role brief. Previous package versions and activation events remain available. Activating an old package restores its eligible matching slots but does not remove slots introduced later. For an exact restore, use a fresh DATA_DIR and import/activate the full active export. The pre-import active-record export is not a full database backup of tasks, runs or inactive packages.

## Portable bundle v1

```json
{
  "version": 1,
  "source": { "system": "hermes", "reference": "Owner-supplied reviewed export" },
  "records": [{
    "id": "writing-preference",
    "agent": "ted",
    "kind": "memory",
    "text": "Owner-reviewed memory content goes here.",
    "sourceRef": "Export-relative origin and record identifier",
    "sourceApproval": "unknown",
    "provenance": { "system": "hermes", "reference": "Original export identifier" }
  }]
}
```

Allowed kinds: `role`, `memory`, `skill`, `skill-reference`, `lesson`. Source systems: `repository`, `hermes`, `claude-mod`, `owner`, `maxbot`. Source approval values: `approved`, `pending`, `rejected`, `unknown`. Provenance records source claims; it is not cryptographic proof that Hermes or Maxwell approved the source.

The importer rejects extra fields, invalid records, duplicate canonical slots, oversized bundles (1 MB), more than 500 records and content over 24,000 characters per record. Bundles contain text, not executable installers or credentials. Native Hermes files and Claude databases must first be converted into this schema from an owner-approved export; the importer does not crawl either host's private storage.

Known names resolve to stable IDs: chief→ted, Fred→archivist, Frank→scout, Ben→finance, Mimi→marketing, Paul→support, Kojo→sales, Lawyer K→legal, Sam/QA→tester, Jessy→designer. Existing generic planner/writer/reviewer runtime roles remain distinct; importing profiles does not automatically make every roster member executable.

At each model session, only that agent's activated records are included, prioritizing role, memory, lessons, skill documents and references. Serialized records are bounded to 32,000 characters and omitted-record counts are explicit. There is no shared writable agent memory, automatic memory extraction, semantic recall service or model-driven skill installation in this first migration stage. No historical skills or broader permissions are assumed to work just because their names are present.

## Next source migration

After the gate-approved inventory, obtain a credential-free export containing the actual Hermes profiles, memories, custom skill documents and lesson provenance. Reconcile it with the repository baseline, stage and review exact changes, then activate the reviewed package. Verify behavior against known prior tasks and restore again with Hermes unavailable before any production cutover. The established Hermes coordinator remains untouched during this work.
