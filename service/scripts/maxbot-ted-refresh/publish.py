"""Write a bounded task projection from Maxbot's SQLite store to stdout."""

from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import sys

_VERSION = re.compile(r"[0-9T:.+Z-]{1,40}")
_FIELD = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}")


def snapshot(database):
    uri = Path(database).resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True, timeout=2)) as db:
        rows = db.execute("""
            SELECT id, json_extract(body, '$.status'), json_extract(body, '$.owner'),
                   json_extract(body, '$.updatedAt'), json_extract(body, '$.workflowId'),
                   count(*) OVER ()
            FROM tasks
            WHERE json_extract(body, '$.status') IS NOT 'done'
            ORDER BY id
            LIMIT 50
        """).fetchall()
    work = [
        dict(id=task, state=state, owner=owner, **(
            {"version": version} if owner == "ted" and not workflow and isinstance(version, str)
            and _VERSION.fullmatch(version) else {}
        ))
        for task, state, owner, version, workflow, _ in rows
        if all(isinstance(value, str) and _FIELD.fullmatch(value) for value in (task, state, owner))
    ]
    payload = dict(schema=1, agent="ted", work=work, omitted=(rows[0][5] if rows else 0) - len(work))
    return dict(**payload, revision=hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest(),
                generatedAt=datetime.now(timezone.utc).isoformat())


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: publish.py <Maxbot SQLite database>")
    print(json.dumps(snapshot(sys.argv[1]), separators=(",", ":")))
