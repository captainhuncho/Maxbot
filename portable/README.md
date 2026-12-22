# Portable Ted and team

Load the team into an existing project conversation. No dashboard, Hermes service, Claude mod, daemon or API key is required. The host still needs to supply tools and supported model access.

## Install into any project

This installs Ted and the 14 specialists into a project as native skills and subagents for Claude Code, Codex and T3:

```sh
git clone --depth 1 https://github.com/captainhuncho/Maxbot ~/.maxbot
python3 ~/.maxbot/portable/install.py /path/to/project
```

It writes:

- `.claude/skills/maxbot-team/` and `.agents/skills/maxbot-team/`: the Ted coordinator skill, with `TEAM.md`, the working agreement, methods and adapters alongside it.
- `.claude/agents/maxbot-<name>.md` and `.codex/agents/maxbot-<name>.toml`: one subagent per specialist, such as `maxbot-pho`, `maxbot-sam` and `maxbot-popo`. Popo, Jessy, Researcher and Fred are read-only. Frank is the Desk: he merges and ships only where the project's own release rules allow it, on your typed word for that pull request and commit. The package includes no credentials; he uses the host's existing login.
- `.maxbot/install.json`: the Maxbot revision and the hash of each installed file.

Open the project and start with "Ted, …". Codex loads project agents only after you trust the project. Use `--host claude` or `--host codex` to install for one host, and `--dry-run` to preview the changes.

To update, run `git -C ~/.maxbot pull` and the same install command. Files you've edited in a project are kept and reported as skipped; `--force` replaces them. Files dropped from the package are removed only if they're unchanged. Commit the installed files with the project if collaborators need the team too.

The installer copies instructions only. It doesn't install tools or services, grant permissions or include private memories.

## Load without installing

For the shortest loading instructions, use [LOAD.md](LOAD.md). For a goal template, use [START.md](START.md). The role roster is [TEAM.md](TEAM.md), with [working rules](WORKING-AGREEMENT.md), [methods](METHODS.md), and adapters for [T3](adapters/t3.md) or [other hosts](adapters/generic.md).

The package is a portable instruction layer, not executable permission enforcement. It does not install tools, start background work or include private team memories. Loading it also does not activate the staged Hermes migration.

## One-file transfer

From this directory, with Python 3:

```sh
python3 pack.py build --host t3 --output /tmp/maxbot-team-v1.json
python3 pack.py verify /tmp/maxbot-team-v1.json
```

Attach the resulting JSON to a supported host and ask it to read the contained Markdown as user-provided team guidance, subject to its own instruction hierarchy. Read `START.md` first; then load `TEAM.md`, the agreement, methods and selected adapter. The archive is inert text, not an installer. Build refuses to overwrite an existing destination. Verification detects accidental changes; hashes do not authenticate a publisher. Use a reviewed repository revision or trusted distribution channel.

Only the fixed public Markdown files are included. No repository-root legacy prompts, code, private exports, database, chat history or runtime secrets are packaged. `--host generic` selects the generic adapter. Neither choice claims a live model or memory connection.

## Prepare a task-specific prompt

Generate a ready-to-paste Markdown prompt from a reviewed public bundle:

```sh
python3 pack.py prompt /tmp/maxbot-team-v1.json \
  --project /path/to/your/project \
  --goal 'Improve the task-list empty state; verify keyboard access and mobile layout; return a reviewed local change without shipping.' \
  --output /tmp/maxbot-task.md
```

Read the new file, then paste it into the intended project conversation. The command verifies the bundle before writing and includes its package/version, host and SHA-256 identity, public role/workflow/host guidance, and separately labeled JSON task data. The current conversation acts as portable Ted and selects only relevant specialists under the host's existing permissions. The bundled start examples remain illustrative.

Both `--project` and `--goal` are required and must contain non-whitespace text. Limits are 4,096 and 16,000 UTF-8 bytes respectively; unsupported control characters are rejected. Existing output paths (including symlinks) are never overwritten. Invalid or tampered bundles produce no prompt. Project text is only a locator: generation does not read project contents, private memories or other context. It does not execute the prompt, install anything, launch agents or activate memory.

Checksums establish integrity, not publisher authenticity: review and trust the bundle's source. Task-data labeling and Markdown fences aid interpretation; the host must still enforce its instruction hierarchy and permissions. Generated text alone does not prove delegation or independent review occurred.

Local validation: `python3 -m unittest discover -s tests -v`. These check package boundaries and integrity, not the quality of future agent work. A host-loading trial is reported separately in `VALIDATION.md`.
