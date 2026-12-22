"""Enable one plugin in the existing YAML list, preserving all other bytes."""
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

config = Path("/srv/ted/.hermes/profiles/ted/config.yaml")
file = config.lstat()
if not stat.S_ISREG(file.st_mode) or file.st_uid != os.getuid():
    raise SystemExit("Unexpected Ted configuration file")
lines = config.read_bytes().splitlines(keepends=True)
start, = [index for index, line in enumerate(lines) if re.fullmatch(rb"plugins:[ \t]*(?:#[^\r\n]*)?\r?\n", line)]
end = next((index for index in range(start + 1, len(lines)) if re.match(rb"[^\s#]", lines[index])), len(lines))
block = lines[start:end]
if any(b"maxbot-ted-refresh" in line for line in block):
    raise SystemExit("Receiver already mentioned in plugin configuration")
enabled, = [i for i in range(start + 1, end) if re.fullmatch(rb"  enabled:[ \t]*(?:#[^\r\n]*)?\r?\n", lines[i])]
items = next((i for i in range(enabled + 1, end) if lines[i].strip() and not lines[i].lstrip().startswith(b"#")), end)
if items == end or not re.match(rb"    -\s", lines[items]):
    raise SystemExit("Ted's enabled plugins are not a block list")
if sys.argv[1:] == ["--check"]:
    print("Ted plugin list is compatible with the scoped edit.")
    raise SystemExit(0)
newline = b"\r\n" if lines[enabled].endswith(b"\r\n") else b"\n"
lines.insert(items, b"    - maxbot-ted-refresh" + newline)
fd, output = tempfile.mkstemp(prefix=".plugin-config-", dir=config.parent)
try:
    with os.fdopen(fd, "wb") as stream:
        os.fchmod(stream.fileno(), stat.S_IMODE(file.st_mode))
        stream.writelines(lines)
    os.replace(output, config)
finally:
    Path(output).unlink(missing_ok=True)
