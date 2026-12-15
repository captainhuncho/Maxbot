# Team v1 validation — 2026-12-15

## Packaging

The initial five standard-library tests passed: both host variants round-trip reproducibly; changed content is rejected; extra/private/duplicate paths are rejected; changed envelope hashes are rejected; unlisted files are excluded and symlinked inputs fail. Both generated bundles passed the CLI verifier. No model, service, installation or memory activation is required for packaging.

T3 bundle SHA-256: `5a5a18764617a4235135f99ed3e522a9f3ff4b6564114a988caf70bd9d666959`.

Generic bundle SHA-256: `723261c65c807645d5b4d7c51321e2784b80f9719f1ac078cdaad100e8d2e88b`.

These are integrity checks, not publisher signatures or tests of agent judgment.

## Existing-project load trial

A separate native reviewer session loaded the T3 package in the existing Maxbot project. It verified the bundle and confirmed that the five Markdown files it read matched the bundle. Its approved task was read-only: inspect dashboard duplicate-submission evidence and identify relevant specialists for future work.

The reviewer inspected `service/test/dashboard.test.ts` and `service/src/core/submissions.ts`. It identified assertions covering same-request reuse, one task/dispatch, changed-payload rejection, receipt reuse after restart, and cross-kind conflicts. It correctly distinguished inspected tests from executed tests. It explicitly left transaction integration, concurrent requests, crash recovery and browser retry behavior unverified within that two-file scope.

It selected Ted for coordination, Pho for implementation, Sam for retry/restart/concurrency checks, Popo for integrity/privacy review, and Jessy only if UI feedback changes. It did not start the starter prompt's example task, modify the project, launch children/services, install tools, access protected memory, or activate the staged migration.

## What this establishes

The portable instructions can be loaded and applied to a bounded existing-project task without the dashboard or Hermes. This was one native reviewer session, not a full team execution, cross-provider T3 delegation, a new-host installation, background operation or private-memory synchronization. Those capabilities still depend on the host and need separate live checks where used.

The source package and ready-to-attach bundles were prepared locally. No GitHub publication is established by this validation record.

## Real T3 team trial and final prompt CLI

The next trial used real T3 delegated specialist sessions. Pho implemented `pack.py prompt`; Sam independently passed 11 Python tests and 37 CLI invocations for T3 and generic bundles; Popo independently inspected the exact files and found no blockers for trusted public bundles. Popo challenged the overly broad privacy claim. The coordinating parent corrected it to say the generator did not load private memories and that output contains supplied bundle/task text, updated the assertion, and passed all 11 tests plus a repeat of Sam's 37-command trial. The final repetition was parent verification, not another independent review.

Jessy's Claude session failed at its weekly subscription limit. The parent handled design inspection; no successful Claude execution or independent Jessy review is claimed. Codex implementation, testing and review sessions completed and returned through T3 completion notifications.

The command accepts a verified bundle, project locator, goal and new output filename. It emits an inert Markdown prompt. Checks cover malformed/tampered bundles, UTF-8 boundaries, lossless task text and refusal to overwrite existing files, directories and symlinks. Source inspection supports no project-file reads; the nonexistent-project test alone does not prove that no reads were attempted.

This demonstrates a bounded team build/test/challenge loop in T3. It does not establish unattended scheduling, universal host compatibility, execution of a generated prompt on another host, or imported private memories. Loading prompts does not itself create agents; the receiving host must actually support and perform delegation. Model access remains subject to the owner's subscriptions and quotas.
