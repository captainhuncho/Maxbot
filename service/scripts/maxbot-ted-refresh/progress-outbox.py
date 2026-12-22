"""Claim or clear the fixed progress mailbox under Ted's OS account."""
import os
from pathlib import Path
import stat
import sys

root = Path("/srv/ted/.hermes/profiles/ted/plugins/maxbot-ted-refresh")
pending = root / "progress-event.json"
claimed = root / ".progress-in-flight.json"

if sys.argv[1:] == ["clear"]:
    claimed.unlink(missing_ok=True)
elif sys.argv[1:] == ["read"]:
    if not claimed.exists() and not claimed.is_symlink():
        try:
            pending.rename(claimed)
        except FileNotFoundError:
            raise SystemExit(0)
    fd = os.open(claimed, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
            raise SystemExit("Invalid progress mailbox")
        sys.stdout.buffer.write(source.read(2049))
else:
    raise SystemExit("Expected read or clear")
