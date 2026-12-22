#!/bin/sh
# Owner-run, read-only deployment metadata. No environment variables, credentials,
# profile contents, Docker socket grants, container changes or service restarts.
set -eu
command -v docker >/dev/null 2>&1 || { echo 'Docker CLI is unavailable.' >&2; exit 1; }
docker container inspect hermes --format '{"image":{{json .Config.Image}},"running":{{json .State.Running}},"networkMode":{{json .HostConfig.NetworkMode}},"ports":{{json .NetworkSettings.Ports}},"mountDestinations":[{{range $i, $m := .Mounts}}{{if $i}},{{end}}{{json $m.Destination}}{{end}}]}'
