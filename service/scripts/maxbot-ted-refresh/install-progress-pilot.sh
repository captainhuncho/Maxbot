#!/bin/sh
# Owner-approved one-task deployment. Only this plugin and pilot units are changed.
set -eu
src=$1
task_version=$2
printf '%s\n' "$task_version" | /usr/bin/grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
files=/usr/local/libexec/maxbot-ted-feed
units=/etc/systemd/system
plugin=/srv/ted/.hermes/profiles/ted/plugins/maxbot-ted-refresh
version_file=/etc/maxbot-ted-progress-pilot.env
test ! -e "$version_file"
test ! -e "$units/maxbot-ted-progress-pilot.service"
test ! -e "$units/maxbot-ted-progress-pilot.timer"
umask 077
printf 'MAXBOT_TASK_VERSION=%s\n' "$task_version" > "$version_file"
/usr/bin/install -m 0644 "$src/apply-progress.py" "$src/apply-showcase-pilot.py" "$src/read-showcase-outbox.py" "$files/"
# Pass the reviewed replacement to Ted as data. Replace the file atomically under Ted's uid.
{ cat "$src/__init__.py"; printf '\n_register_reader = register\ndef register(ctx):\n    _register_reader(ctx)\n    register_progress_pilot(ctx)\n'; } |
    /usr/bin/setpriv --reuid=ted --regid=ted --init-groups /bin/sh -ec '
      cd "$1"
      umask 077
      tmp=$(/usr/bin/mktemp .plugin-update.XXXXXX)
      trap "rm -f -- \"$tmp\"" EXIT
      cat > "$tmp"
      mv -f -- "$tmp" __init__.py
    ' sh "$plugin"
/usr/bin/install -m 0644 "$src/maxbot-ted-progress-pilot.service" "$src/maxbot-ted-progress-pilot.timer" "$units/"
/usr/bin/systemctl daemon-reload
/usr/bin/systemctl start maxbot-ted-progress-pilot.service
/usr/bin/systemctl start maxbot-ted-progress-pilot.timer
