#!/usr/bin/env bash
# Start the gateway and the quick tunnel in a tmux session, each kept running.
#
#   scripts/up.sh /srv/projects/alpha /srv/projects/beta
#   READER_SAVE_ANSWERS=1 scripts/up.sh ...   let signed-in admins and editors save answers
#   scripts/up.sh --down          stop both
#
# The gateway is agent2reader's own (scripts/serve-reader.py: users from
# ~/.secrets/reader-users.yaml, see docs/users.md); set the Worker's SIGN_IN var to
# "gateway" so sign-in goes to it.
#
# Run it again after a reboot. `tmux attach -t agent2reader` shows the two logs
# (AGENT2READER_TMUX: another name for the session).
set -euo pipefail

# The app was called kb-reader once: its variable is still read, and a session of that name may
# still be up, on the port this one needs.
session="${AGENT2READER_TMUX:-${KB_READER_TMUX:-agent2reader}}"
earlier="${KB_READER_TMUX:-kb-reader}"
here="$(cd "$(dirname "$0")" && pwd)"

up=""
for name in "$session" "$earlier" kb-reader; do
  # "=": this name, not one that begins with it
  if [ -z "$up" ] && tmux has-session -t "=$name" 2>/dev/null; then up="$name"; fi
done

if [ "${1:-}" = "--down" ]; then
  [ -n "$up" ] && tmux kill-session -t "=$up" 2>/dev/null && echo "stopped" || echo "not running"
  exit 0
fi
[ $# -ge 1 ] || { echo "usage: $0 KB_DIR [KB_DIR...]   |   $0 --down" >&2; exit 2; }
if [ -n "$up" ]; then
  echo "already running (tmux session '$up'); stop it first with: $0 --down" >&2
  exit 1
fi

export PATH="$HOME/.local/bin:$PATH"
dirs=""
for dir in "$@"; do
  dirs+=" $(printf '%q' "$dir")"
done
# The tunnel script waits for the gateway by itself, and is restarted until it finds it.
save=""
[ "${READER_SAVE_ANSWERS:-}" = "1" ] && save=" --save-answers"
tmux new-session -d -s "$session" -n gateway \
  "A2KB_PATH=$(printf '%q' "${A2KB_PATH:-}") READER_KB_PACKAGE=$(printf '%q' "${READER_KB_PACKAGE:-}") READER_BIND=127.0.0.1:8780 $here/supervise.sh $here/serve-reader.py$save$dirs"
tmux new-window -t "$session" -n tunnel "READER_BIND=127.0.0.1:8780 $here/supervise.sh $here/quick-tunnel.sh"
echo "started tmux session '$session' (windows: gateway, tunnel)"
