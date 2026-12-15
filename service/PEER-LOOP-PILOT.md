# Live peer-loop pilot — 2026-12-14

The registered coding dispatch and full peer gate passed on a small numeric-clamp fixture using existing subscription logins. No always-on worker was started.

## Execution

- Owner-selected scope: `clamp.cjs` editable; `clamp.test.cjs` read-only; fixed Node test command.
- Contract: finite numeric inputs, ordered bounds, inclusive clamping, unchanged public API. Invalid inputs, new validation and UI work explicitly excluded.
- Pho proposed a correction; Sam ran eight real cases in Bubblewrap; initial security review passed.
- Planner, builder/peer, tester and Ted used Codex. Designer and security peer used Claude Code. All used fresh role sessions and CLI-default models.
- All six peer/adjudication reports referenced artifact `4545bd99d185dcfe75f44e0c9248abe3768d57c4750dced5bf2a986be65d5fc6`.
- The peer gate approved on the first candidate. Dispatch completed; job remains `awaiting_owner`, not accepted.
- Exported patch passed `git apply --check`. Original source remained unchanged. No Docker, sudo, deployment or API-key fallback was used.

## Evidence of substantive review

The reports did more than repeat the passing test result:

- The designer examined signed-zero behaviour and whether inclusive endpoints preserve the original value.
- The builder compared the explicit comparisons with a shorter Math.min/Math.max alternative, noting the signed-zero difference.
- The tester identified that equal-bound tests did not cover inputs outside that bound. The reviewer distinguished code inspection from tests actually executed.
- The security peer challenged an earlier review's file-mode assertion because its own supplied transcript lacked mode metadata. It marked that statement unverified instead of repeating it as established evidence.
- Ted incorporated those points, kept the result within the owner's explicit criteria, and treated the extra test suggestions as non-blocking follow-up rather than inventing new scope.

The patch uses two strict comparisons and returns the original value when it is inside the range. All peers returned pass with concrete evidence; no revision was requested.

## Limits

This validates a live first-round coordinator dispatch, cross-role critique, adjudication, exact-artifact peer gate and patch export on one small Node fixture. It does not validate the normal conversational intake with a live Ted session, visual/browser design review, production deployment, arbitrary repositories or Gemini. The automatic rework path was not exercised live in this run; fixture tests cover rework, prior-evidence retention, unresolved dissent and the two-candidate cap. Passing peer reports are assessments, not proof of the globally best design or a security certification.

Local evidence was saved as `report.json`, `discussion.json`, `brief.json`, `change.patch` and the SQLite state directory under the pilot output. The full owner-registered fixture repository was temporary and removed afterward; its pinned source and proposed edits remain in the database artifact.
