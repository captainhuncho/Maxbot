# Owner-run Hermes export — no model connection required

The exporter is `scripts/export-hermes.py`. It uses Python's standard library only: no Hermes import/CLI, model, API, network, package installation or credential lookup. It reads selected documents and writes a new private export directory. It never modifies source files, stops services or activates records in Maxbot.

This is an **owner-run** procedure. The assistant has not run it on `/srv/ted` or read that protected storage. Only fixture data was used for development and verification.

## Run on Forza

Review the script if desired, then run in your own terminal:

```sh
sudo /usr/bin/python3 -I /home/maxwell/Maxbot/service/scripts/export-hermes.py \
  --home /srv/ted/.hermes \
  --agent ted \
  --output /home/maxwell/Maxbot/service/data/hermes-owner-export-01 \
  --owner maxwell
```

Enter your password in the terminal. Sudo is used by you for this one export; no sudo or Docker access is granted to an agent. `--owner maxwell` gives you ownership of the resulting directory/files. The output directory is mode 0700 and files are mode 0600. If that output directory already exists, choose a new suffix; it will not be overwritten.

The terminal prints counts only. Share the completion summary, not your password or the private bundle contents. Inspect `report.json` privately before importing. Common credential patterns are screened, but arbitrary prose cannot be guaranteed secret-free by pattern matching. Files flagged as possibly containing secrets are omitted wholesale and reported by path/reason, never printed. Sanitize or select any omitted material manually before a later import.

## What is selected

For the default home, assigned explicitly to `ted`:

- `SOUL.md` and `AGENTS.md` as role/reference documents.
- `memories/MEMORY.md` and `memories/USER.md` as memories.
- Markdown documents within `skills/`, including `SKILL.md` and Markdown references, to depth eight.

The layout follows the upstream [memory documentation](https://hermesagent.com/docs/user-guide/features/memory) and [skills documentation](https://hermesagent.com/docs/user-guide/features/skills), checked 2026-12-14. Your installed layout may differ; missing files appear in the report rather than being invented.

Credentials, config/environment files, databases, conversation transcripts, pending approvals, executable scripts, binaries and non-Markdown skill assets are outside the selection. Symlinked paths and multiply-linked files are skipped. There is no discovery of external skill directories through configuration. Custom roles stored only in configuration or chat history therefore require a separate reviewed export. Markdown skills are portable documents, not proof that their referenced tools/scripts work in Maxbot.

Every exported record has `sourceApproval: unknown`. The exporter does not infer approved lessons from memories or prompts. Source text cannot grant permissions or authorize actions after import.

## Large skill catalogs

For a reliable first pass of roles and memory, append `--skip-skills` to the command. No skill document is read in that mode; the report still lists up to 1,000 immediate skill-directory entries as metadata to help choose later batches.

Use `--skill-dir <relative-directory-under-skills>` in a later run with a new output directory to export a smaller skill batch. Roles and memory are included again; stable record IDs let the importer identify unchanged records. Review partial-selection markers and never treat a bounded batch as the whole catalog. Do not change `--home` to a skill directory: keep the actual Hermes home and select the subtree with `--skill-dir`.

## Other team profiles

`report.json` lists visible profile directory names in `availableProfiles`, but their contents are not exported automatically. If you know that profile `work` belongs to Sam, add an explicit mapping on a new export:

```sh
# Add this argument to the command above, with a NEW output directory:
--profile work=sam
```

Repeat `--profile directory-name=agent-id` for other known team members. Known aliases map to Maxbot's canonical IDs, e.g. Sam→tester and Jessy→designer. Names alone are not evidence of ownership: check the profile assignment yourself. Profiles in another Hermes home need a separate invocation with that home and the correct `--agent`. Do not merge one agent's private memory into another's merely because they share a machine.

## Output and review

- `bundle-001.json`, possibly additional numbered bundles: directly compatible with Maxbot identity bundle v1.
- `report.json`: included/skipped source paths, reasons, per-file hashes, part counts, bundle hashes, profile inventory and scope limitations. It contains no document bodies, but still has private metadata.

Long documents are split losslessly into ordered records to fit the importer's record limit. Bundle sizes and record counts are bounded. All text remains in the export; runtime context budgets can omit some records from an individual model session and report that count. Files over 256 KB are skipped. Within a home, the 4,000-file skill scan limit or 16 MB document limit now ends collection with a clearly marked partial export instead of discarding roles, memory and already collected skills. `selectionLimits` records the stopping point; the terminal prints PARTIAL SELECTION. Across multiple selected homes the aggregate 16 MB limit still fails the run, so export agents separately if needed. This is a per-file stable read, not an atomic backup of a live home. For a consistent point in time, pause writes through your normal owner controls first; the script will not stop anything itself.

After private review, stage a bundle without activating it:

```sh
cd /home/maxwell/Maxbot/service
/opt/floortest-scanner/node/bin/node dist/cli.js identity-import \
  data/hermes-owner-export-01/bundle-001.json
```

Repeat only for the numbered `bundle-*.json` files listed in the report, not `report.json`. Inspect each returned package hash with `identity-preview` and `identity-show`. Reconcile existing repository roles and owner memories before explicit `identity-activate`. Exported historical instructions remain reference data under the runtime's current permissions. No automatic import or activation occurs when you run the exporter. Activation merges records; it does not remove records absent from a later export. In particular, when a document shrinks, earlier trailing chunks can remain active. Reconcile old versions explicitly or use a fresh reviewed identity store for an exact restore; do not treat repeated activation as full synchronization.

## Validation

The service suite contains exporter fixtures covering source preservation, private permissions, import compatibility, credential indicators, links, invalid text, explicit profile mapping, Unicode/large-document splitting, missing input and refusal to overwrite or write into the source. No real Hermes storage or credentials were used. Exit 0 means records exported (possibly a clearly flagged partial selection), 2 means no records found (inspect report), and 1 means the run failed (do not import a partial output).
