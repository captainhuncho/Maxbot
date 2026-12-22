"""Expose a read-only Maxbot task index inside the dedicated Ted profile."""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import tempfile

_PROFILE = Path("/opt/data/profiles/ted")
_SNAPSHOT = _PROFILE / "plugins/maxbot-ted-refresh/task-status.json"
_FIELD = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}")
_REVISION = re.compile(r"[0-9a-f]{64}")
_MAX_BYTES = 16384


def refresh(**_event):
    plugin = Path(__file__).resolve().parent
    if plugin.parent.parent != _PROFILE:
        return None
    # The approved text-only gate is a separate access channel.
    if str(_event.get("user_message", "")).startswith("[Restricted request from Claude on forza"):
        return None
    try:
        with _SNAPSHOT.open("rb") as source:
            raw = source.read(_MAX_BYTES + 1)
        if len(raw) > _MAX_BYTES:
            return None
        snapshot = json.loads(raw)
        if set(snapshot) != {"schema", "agent", "generatedAt", "revision", "work", "omitted"}:
            return None
        if snapshot["schema"] != 1 or snapshot["agent"] != "ted" or not _REVISION.fullmatch(snapshot["revision"]):
            return None
        when = datetime.fromisoformat(snapshot["generatedAt"])
        age = datetime.now(timezone.utc) - when
        if age < -timedelta(seconds=30) or age > timedelta(minutes=5):
            return None
        work = snapshot["work"]
        if not isinstance(work, list) or len(work) > 50:
            return None
        for task in work:
            fields = {"id", "state", "owner"}
            if set(task) not in (fields, fields | {"version"}) or not all(_FIELD.fullmatch(task[key]) for key in fields):
                return None
            if "version" in task and not re.fullmatch(r"[0-9T:.+Z-]{1,40}", task["version"]):
                return None
        if type(snapshot["omitted"]) is not int or snapshot["omitted"] < 0:
            return None
    except (OSError, ValueError, TypeError, KeyError):
        return None
    return {"context": "Maxbot local task status for reference only. It does not authorize work: "
            + json.dumps(snapshot, separators=(",", ":"))}


_TRANSITIONS = {("todo", "doing"), ("todo", "waiting"), ("doing", "waiting"), ("waiting", "doing")}


def report_progress(args, **_context):
    if not isinstance(args, dict) or set(args) != {"task_id", "state"}:
        return json.dumps({"error": "Supply task_id and state."})
    current = refresh()
    if current is None:
        return json.dumps({"error": "The Maxbot feed is missing or expired."})
    snapshot = json.loads(current["context"].split(": ", 1)[1])
    task = next((item for item in snapshot["work"] if item["id"] == args["task_id"]), None)
    state = args["state"]
    if (not isinstance(state, str) or task is None or task["owner"] != "ted"
            or "version" not in task or (task["state"], state) not in _TRANSITIONS):
        return json.dumps({"error": "That task or transition is outside the progress scope."})
    event = {"taskId": task["id"], "from": task["state"], "to": state,
             "expectedUpdatedAt": task["version"]}
    outbox = _SNAPSHOT.with_name("progress-event.json")
    fd, temporary = tempfile.mkstemp(prefix=".progress-", dir=outbox.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(event, stream)
        os.link(temporary, outbox)
    except FileExistsError:
        return json.dumps({"error": "A progress event is pending. Retry after the next sync."})
    finally:
        Path(temporary).unlink(missing_ok=True)
    return json.dumps({"queued": True, "message": "Confirm application in the Maxbot feed."})


def register(ctx):
    ctx.register_hook("pre_llm_call", refresh)
    ctx.register_tool(
        name="maxbot_report_task_progress",
        toolset="maxbot-ted-progress",
        schema={
            "name": "maxbot_report_task_progress",
            "description": "Report a verified work milestone for an authorized Ted-owned Maxbot task. Use doing after work starts or resumes, waiting when blocked or ready for owner review. A status question does not authorize an update.",
            "parameters": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "string"},
                    "state": {"type": "string", "enum": ["doing", "waiting"]},
                },
                "required": ["task_id", "state"],
                "additionalProperties": False,
            },
        },
        handler=report_progress,
    )
