#!/bin/sh
# Run only after owner approval for Ted profile deployment and a Hermes restart.
set -eu
src=$1
files=/usr/local/libexec/maxbot-ted-feed
units=/etc/systemd/system
plugin=/srv/ted/.hermes/profiles/ted/plugins/maxbot-ted-refresh
test ! -e "$units/maxbot-ted-progress.service"
test ! -e "$units/maxbot-ted-progress.timer"
/usr/bin/install -m 0644 "$src/apply-progress.py" "$src/progress-outbox.py" "$files/"
/usr/bin/install -m 0644 "$src/maxbot-ted-progress.service" "$src/maxbot-ted-progress.timer" "$units/"
/usr/bin/systemctl daemon-reload
/usr/bin/setpriv --reuid=ted --regid=ted --init-groups /bin/sh -ec '
    cd "$1"
    umask 077
    tmp=$(/usr/bin/mktemp .plugin-update.XXXXXX)
    trap "rm -f -- \"$tmp\"" EXIT
    cat > "$tmp"
    mv -f -- "$tmp" __init__.py
' sh "$plugin" < "$src/__init__.py"
/usr/bin/docker restart hermes
/usr/bin/install -m 0644 "$src/publish.py" "$files/publish.py.new"
/usr/bin/mv -f "$files/publish.py.new" "$files/publish.py"
/usr/bin/systemctl start maxbot-ted-feed.service
/usr/bin/systemctl start maxbot-ted-progress.service
/usr/bin/systemctl enable --now maxbot-ted-progress.timer
/usr/bin/systemctl stop maxbot-ted-progress-pilot.timer
/usr/bin/systemctl is-active maxbot-ted-progress.timer
