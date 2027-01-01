#!/usr/bin/env bash
# Keep a command running: start it again when it exits, with a pause that grows while
# it keeps failing quickly. For machines with no service manager (a container whose
# init is not systemd); under systemd, use a unit with Restart=always instead.
#
#   scripts/supervise.sh scripts/serve-reader.py /srv/projects/alpha
set -uo pipefail

[ $# -ge 1 ] || { echo "usage: $0 COMMAND [ARG...]" >&2; exit 2; }
delay=5
while true; do
  started=$(date +%s)
  "$@"
  code=$?
  # A run that lasted a while was healthy: start over with a short pause.
  if [ $(( $(date +%s) - started )) -gt 300 ]; then
    delay=5
  fi
  echo "$(date '+%F %T') '$1' exited with $code; starting again in ${delay}s" >&2
  sleep "$delay"
  delay=$(( delay * 2 ))
  [ "$delay" -gt 300 ] && delay=300
done
