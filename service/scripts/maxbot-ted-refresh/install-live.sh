#!/bin/sh
# Owner-approved deployment. Invoke as root with the reviewed source directory.
set -eu
src=$1
files=/usr/local/libexec/maxbot-ted-feed
plugin=/srv/ted/.hermes/profiles/ted/plugins/maxbot-ted-refresh
units=/etc/systemd/system
as_ted() { /usr/bin/setpriv --reuid=ted --regid=ted --init-groups "$@"; }
test ! -e "$files"
test ! -e "$units/maxbot-ted-feed.service"
test ! -e "$units/maxbot-ted-feed.timer"
/usr/bin/install -d -m 0755 "$files"
/usr/bin/install -m 0644 "$src/configure.py" "$src/publish.py" "$src/receive.py" "$files/"
as_ted /usr/bin/python3 -I "$files/configure.py" --check
as_ted /usr/bin/mkdir -m 0700 "$plugin"
/usr/bin/install -o ted -g ted -m 0600 "$src/plugin.yaml" "$src/__init__.py" "$plugin/"
/usr/bin/install -m 0644 "$src/maxbot-ted-feed.service" "$src/maxbot-ted-feed.timer" "$units/"
/usr/bin/systemctl daemon-reload
/usr/bin/systemctl start maxbot-ted-feed.service
as_ted /usr/bin/python3 -I "$files/configure.py"
/usr/bin/systemctl enable --now maxbot-ted-feed.timer
/usr/bin/systemctl is-active maxbot-ted-feed.timer
