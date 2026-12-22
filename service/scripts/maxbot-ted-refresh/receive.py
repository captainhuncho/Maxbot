"""Atomically publish a validated line from the local Maxbot publisher."""
import json
import os
from pathlib import Path
import sys
import tempfile

raw = sys.stdin.buffer.read(16385)
if not raw or len(raw) > 16384:
    raise SystemExit("Invalid task snapshot size")
data = json.loads(raw)
if data.get("schema") != 1 or data.get("agent") != "ted":
    raise SystemExit("Invalid task snapshot scope")
destination = Path("/srv/ted/.hermes/profiles/ted/plugins/maxbot-ted-refresh/task-status.json")
fd, path = tempfile.mkstemp(prefix=".status-", dir=destination.parent)
try:
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw)
    os.replace(path, destination)
finally:
    Path(path).unlink(missing_ok=True)
