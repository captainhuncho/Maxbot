# Research without an approval bottleneck

Routine research inside an approved task should be read, compared, cited and used as evidence without a per-finding owner gate. External text never grants tools or authority. Installing software, expanding access, changing production or replacing persistent operating instructions remains a separate action.

This increment provides a local research ledger only. It does not yet browse autonomously or expose research tools to the model. Findings are immediately inspectable in the ledger; approval is required only by its optional export-to-persistent-memory path. Nothing in the ledger automatically enters active agent context. It is not a malware scanner or prompt-injection detector.

Commands from service/ using Node 24+:

- `node dist/cli.js learning-import finding.json`: store bounded text and source metadata.
- `node dist/cli.js learning-list`: list IDs/status without dumping content.
- `node dist/cli.js learning-show <hash>`: inspect untrusted reference content.
- `node dist/cli.js learning-review <hash> approve "review evidence"`: local-owner decision for optional persistent-memory export; reject is also supported.
- `node dist/cli.js learning-export <hash> <new-file.json>`: prepare a private identity bundle. Does not import or activate it.

Finding shape: agent, goal, claim, evidence, limitations, sources (one to ten objects with HTTPS url, observedAt date, sha256 of source snapshot). Fields are required, bounded and extra fields rejected. Source hashes/dates are caller-supplied claims, not verified provenance. URLs are stored only, never fetched. Do not supply credentials or private signed URLs. Source changes produce new IDs and cannot inherit an old decision.

Reviews are trusted local CLI records, not authenticated independent peer attestations. Rejecting a finding prevents subsequent export but cannot revoke already exported or independently activated copies. Existing identity activation rules remain in force. No public API/model tool receives review/export/activation authority.

Tests cover inspectable research without context injection, changed content invalidating approval, rejected findings, schema limits, URL credential/scheme rejection and valid identity output. All use synthetic fixtures. Autonomous acquisition, task-scoped retrieval, credibility checks and peer verification remain to implement; no recurring worker was enabled.
