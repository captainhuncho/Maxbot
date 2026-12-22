"""Read only the exact approved pilot outbox as the Ted service account."""
import os
import stat
import sys

path = "/srv/ted/.hermes/profiles/ted/plugins/maxbot-ted-refresh/showcase-review.json"
try:
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
except FileNotFoundError:
    raise SystemExit(0)
with os.fdopen(fd, "rb") as source:
    info = os.fstat(source.fileno())
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
        raise SystemExit("Invalid Ted pilot outbox")
    sys.stdout.buffer.write(source.read(2049))
