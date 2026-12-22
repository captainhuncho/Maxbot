#!/bin/sh
# Run only with an isolated container, with the pilot plugin and fixture root
# mounted read-only at /pilot. The scratch Hermes home is disposable.
set -eu
export HERMES_HOME=/tmp/maxbot-refresh-hermes
mkdir -p "$HERMES_HOME/plugins"
cp -R /pilot/maxbot-refresh-pilot "$HERMES_HOME/plugins/maxbot-refresh-pilot"
printf 'plugins:\n  enabled: [maxbot-refresh-pilot]\n' > "$HERMES_HOME/config.yaml"
cd /opt/hermes
python -B - <<'PY'
import json
import os
from pathlib import Path

from hermes_cli.plugins import discover_plugins, invoke_hook

pilot = json.loads(Path("/pilot/pilot.json").read_text())
snapshot = Path(os.environ["HERMES_HOME"]) / "plugins/maxbot-refresh-pilot/synthetic-snapshot.json"
discover_plugins()
for key in ("before", "after"):
    entry = pilot[key]
    task = entry["work"][0]
    expected = {"revision": entry["revision"], **{field: task[field] for field in ("id", "owner", "state")}}
    staged = snapshot.with_suffix(".tmp")
    staged.write_text(json.dumps(expected))
    staged.replace(snapshot)
    results = invoke_hook("pre_llm_call", session_id=f"pilot-{key}",
                          user_message="What is the current pilot status?",
                          conversation_history=[], is_first_turn=True,
                          model="synthetic", platform="desktop")
    received = [item["context"].split(": ", 1)[1] for item in results
                if isinstance(item, dict) and isinstance(item.get("context"), str)
                and item["context"].startswith("Synthetic Maxbot pilot status for reference only: ")]
    assert [json.loads(item) for item in received] == [expected], "Hermes hook did not return the current revision"
    print(f"Hermes hook resolved {key} revision {expected['revision'][:12]} ({expected['state']})")
PY
