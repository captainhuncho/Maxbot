"""Consume a fixed Ted outbox event using an owner-pinned task version."""

import importlib.util
import json
from pathlib import Path
import sys

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


progress = load("apply_progress", "apply-progress.py")
snapshot = load("publish", "publish.py").snapshot


def consume(database, expected_version, event):
    if not isinstance(event, dict) or set(event) != {"taskId", "from", "to", "revision"}:
        raise ValueError("Invalid pilot event")
    if (event["taskId"], event["from"], event["to"]) != ("1", "todo", "waiting"):
        raise ValueError("Only the task #1 review-ready transition is enabled")
    current = snapshot(database)
    if {"id": "1", "owner": "ted", "state": "waiting"} in current["work"]:
        return {"state": "already-waiting"}
    if event["revision"] != current["revision"]:
        raise ValueError("Progress event does not match the current feed")
    return progress.apply(
        database, {**{k: event[k] for k in ("taskId", "from", "to")},
                   "expectedUpdatedAt": expected_version}, allow_showcase_review=True,
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: apply-showcase-pilot.py <database> <owner-pinned-task-version>")
    raw = sys.stdin.buffer.read(2049)
    if not raw:
        raise SystemExit(0)
    if len(raw) > 2048:
        raise SystemExit("Pilot event too large")
    try:
        print(json.dumps(consume(*sys.argv[1:], json.loads(raw))))
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
