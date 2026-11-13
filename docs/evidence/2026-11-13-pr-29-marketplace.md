# Release: the repo is a plugin marketplace for the Ted mod (PR #29)

- **Date:** 2026-11-13
- **PR:** https://github.com/captainhuncho/Maxbot/pull/29 (`team/marketplace` into `main`), merge commit `eb24de1`
- **Previous `main`:** `2e7c00d` (rollback target: a revert PR of `eb24de1`)
- **Also in this release, evidence only:** PR #28, merge commit `2e7c00d` (the release note for PR #27); nothing deployed.

## What went out

- `.claude-plugin/marketplace.json` at the repo root, listing `./mod` as `chief-of-staff` in a marketplace named `maxbot`.
- An Install section in `mod/README.md`.
- No mod code changed; the hooks are as merged in `8976e3c`.

## Why

A user-level install made earlier the same day linked `mod/` into another marketplace folder on Maxwell's Mac. It never loaded. `claude plugin list` reported: `Path escapes plugin directory: ./register.tsx (hooks)`. Claude refuses a plugin whose files resolve outside its marketplace folder. That install was reported as working after its files and its setting were checked, not whether it loaded; the error was found when `/lesson` was missing in a fresh session.

## Access changes

None in the repo. On Maxwell's Mac the mod now loads in every Claude session, so the team's guards run in every project's sessions.

## Checks

| Check | Result |
|---|---|
| `claude plugin validate .` on the branch at `295840a` | Passed, with warnings (no marketplace description, no author in `plugin.json`) |
| `claude plugin test mod` on the branch | Passed: 33 pass, 0 fail |
| CI on PR #29 at `295840a`: `mod (validate, test)`, `service (typecheck, lint, test)` | Passed |
| CI on `main` at `2e7c00d` | Passed |
| CI on `main` at `eb24de1` | Passed |

## Install on Maxwell's Mac, done after the merge

- Removed, on Maxwell's yes: the plugin install `chief-of-staff@owner-mods`, the link to `mod/` in the other marketplace folder, and its entry in that marketplace's file (restored from the backup taken before the edit).
- Added the main checkout as the marketplace `maxbot` in user settings and installed `chief-of-staff@maxbot` at user scope.

| Live check | Result |
|---|---|
| `claude plugin list` | `chief-of-staff@maxbot`, read from the checkout's `mod/`, enabled |
| Fresh headless session, `/lesson` | `Blocked: only Maxwell decides a lesson, by typing /lesson himself.` The command exists, and the guard refused a run that was not Maxwell typing |
| Fresh headless session, `/team` | `My team opened.` |
| A desktop app session open at the time | Picked up the team's tools and agent types |

## Live versus unfinished

- **On `main`:** the marketplace file and the install notes.
- **Running:** the mod in every new Claude session on Maxwell's Mac, read from the main checkout. That checkout must stay on `main`.
- **Not checked live:** `/lesson` typed by Maxwell himself (terminal or desktop app); the Approve and Reject buttons in the My team pane.
- **Not deployed:** `service/` (the always-on Ted) is not running anywhere.
