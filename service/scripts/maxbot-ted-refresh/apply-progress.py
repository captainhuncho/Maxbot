"""Apply a progress event received through a trusted Ted-only transport."""

from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import json
import re
import sqlite3
import sys

_TRANSITIONS = {("todo", "doing"), ("todo", "waiting"), ("doing", "waiting"), ("waiting", "doing")}
_TASK_ID = re.compile(r"[1-9][0-9]{0,17}")


def apply(database, event, *, allow_showcase_review=False):
    if not isinstance(event, dict) or set(event) != {"taskId", "from", "to", "expectedUpdatedAt"}:
        raise ValueError("Invalid progress event")
    if not all(isinstance(value, str) for value in event.values()):
        raise ValueError("Invalid progress event values")
    task_id = event["taskId"]
    transition = event["from"], event["to"]
    if not _TASK_ID.fullmatch(task_id) or transition not in _TRANSITIONS:
        raise ValueError("Task or transition is outside Ted's progress scope")
    if not 1 <= len(event["expectedUpdatedAt"]) <= 40:
        raise ValueError("Invalid task version")
    uri = Path(database).resolve().as_uri() + "?mode=rw"
    with closing(sqlite3.connect(uri, uri=True, timeout=5)) as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT body FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if row is None:
            raise ValueError("Unknown task")
        task = json.loads(row[0])
        if task["owner"] != "ted" or task.get("workflowId"):
            raise ValueError("Task is outside Ted's progress scope")
        if (task["status"], task["updatedAt"]) != (event["from"], event["expectedUpdatedAt"]):
            raise ValueError("Stale or already-applied progress event")
        now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        if now <= task["updatedAt"]:
            raise ValueError("Task version is ahead of the Maxbot clock")
        task.update(status=event["to"], updatedAt=now)
        db.execute("UPDATE tasks SET body = ? WHERE id = ?", (json.dumps(task), task_id))
        db.commit()
    return dict(taskId=task_id, state=task["status"], updatedAt=now)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: apply-progress.py <Maxbot SQLite database>")
    raw = sys.stdin.buffer.read(2049)
    if not raw:
        raise SystemExit(0)
    try:
        if len(raw) > 2048:
            raise ValueError("Progress event is too large")
        print(json.dumps(apply(sys.argv[1], json.loads(raw))))
    except ValueError:
        print(json.dumps({"outcome": "rejected", "reason": "Invalid, stale, or out-of-scope progress event"}))
    except sqlite3.Error:
        raise SystemExit("Progress database unavailable; the event will be retried") from None
