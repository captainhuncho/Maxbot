# Live subscription pilot — 2026-12-14

The small addition fixture completed using existing official CLI logins:

- Pho: `codex-cli`, ChatGPT login, CLI default model, Codex 0.174.0.
- Sam: real Bubblewrap execution, no network or writable source mount.
- Popo: `claude-cli`, Claude subscription login, CLI default model, Claude Code 2.1.332.
- Four model-response invocations in total (proposal and completion for each specialist).
- Tests passed; independent review passed; exported patch passed `git apply --check`.
- Original source remained unchanged. Final state: `awaiting_owner`; not accepted or published.
- No Docker, sudo or API-key fallback was used.

Artifact: `d58453b09f9c92d0cc7b66d727ff0bc4be536d9bcdaf7981d493e6c6c7edb3e8`.

The patch replaces subtraction with addition in one existing function. This validates the subscription handoff and execution path; it does not establish performance on larger projects, all models, or Gemini. CLI defaults were selected, so this report does not assert an independently verified resolved model ID. Subscription quotas and account-level extra-usage settings remain applicable.

Reproduce with `COS_PROVIDER=codex-cli COS_POPO_PROVIDER=claude-cli COS_ALLOW_API_BILLING=0 node dist/cli.js code-pilot-live <new-output-directory>` from `service/`, after building and signing in through the official CLIs.
