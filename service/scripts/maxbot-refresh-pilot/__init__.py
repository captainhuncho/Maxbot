"""Read the current synthetic pilot snapshot before each Hermes turn."""

import json
from pathlib import Path
import re

_SNAPSHOT = Path(__file__).with_name("synthetic-snapshot.json")
_REVISION = re.compile(r"[a-f0-9]{64}")


def refresh(**_event):
    try:
        with _SNAPSHOT.open("rb") as source:
            data = source.read(1025)
        if len(data) > 1024:
            return None
        snapshot = json.loads(data)
    except (OSError, ValueError):
        return None
    if not isinstance(snapshot, dict) or set(snapshot) != {"revision", "id", "state", "owner"}:
        return None
    revision = snapshot["revision"]
    if not isinstance(revision, str) or not _REVISION.fullmatch(revision):
        return None
    if snapshot["id"] != "pilot-01" or snapshot["owner"] != "ted" or snapshot["state"] not in ("todo", "doing"):
        return None
    return {"context": "Synthetic Maxbot pilot status for reference only: " + json.dumps(snapshot)}


def register(ctx):
    ctx.register_hook("pre_llm_call", refresh)
