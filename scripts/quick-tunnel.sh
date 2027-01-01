#!/usr/bin/env bash
# A Cloudflare quick tunnel to the local gateway, with the Worker pointed at it.
#
#   scripts/quick-tunnel.sh
#
# For trying things out. A quick tunnel gets a random *.trycloudflare.com address that
# changes every time cloudflared starts, and Cloudflare makes no promise about it staying
# up; each start therefore updates the Worker's GATEWAY_ORIGIN secret. For lasting use,
# create a named tunnel on your own domain and run worker/set-gateway.sh once.
#
# The address is not a secret on its own (the gateway still demands its bearer token),
# but there is no reason to publish it either: it is written to the Worker, not printed.
#
# Environment: READER_BIND (default 127.0.0.1:8780), CLOUDFLARED (default: from PATH).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
target="${READER_BIND:-127.0.0.1:8780}"
cloudflared="${CLOUDFLARED:-cloudflared}"
log="$(mktemp -t kb-quick-tunnel.XXXXXX)"
pid=""
cleanup() {
  [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  rm -f -- "$log"
}
trap cleanup EXIT INT TERM

# --http-host-header: the gateway only answers for host names it expects, and it expects
# its own listen address, not the random public one.
"$cloudflared" tunnel --no-autoupdate --url "http://$target" --http-host-header "$target" > "$log" 2>&1 &
pid=$!

url=""
for _ in $(seq 1 60); do
  url="$(grep -o -m1 'https://[a-z0-9-]*\.trycloudflare\.com' "$log" || true)"
  [ -n "$url" ] && break
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "cloudflared exited before it had an address:" >&2
    tail -n 5 "$log" >&2
    exit 1
  fi
  sleep 1
done
[ -n "$url" ] || { echo "no tunnel address after 60 s" >&2; exit 1; }

# The new name needs a moment before it resolves and reaches the gateway.
ready=""
for _ in $(seq 1 45); do
  if curl -fsS -o /dev/null --max-time 10 "$url/api/health" 2>/dev/null; then
    ready=1
    break
  fi
  sleep 2
done
[ -n "$ready" ] || { echo "the tunnel never reached the gateway at $target (is it running?)" >&2; exit 1; }

"$here/../worker/set-gateway.sh" "$url" > /dev/null
echo "$(date '+%F %T') tunnel is up and the Worker points at it"

# A quick tunnel can be withdrawn by Cloudflare at any time ("Tunnel not found"), and
# cloudflared then retries for ever on a dead address. Check it from outside once a
# minute; after three failures in a row, stop, so the supervisor starts a new tunnel and
# points the Worker at the new address.
misses=0
while kill -0 "$pid" 2>/dev/null; do
  sleep 60
  if curl -fsS -o /dev/null --max-time 15 "$url/api/health" 2>/dev/null; then
    misses=0
  else
    misses=$((misses + 1))
    if [ "$misses" -ge 3 ]; then
      echo "$(date '+%F %T') the tunnel stopped answering; starting a new one" >&2
      exit 1
    fi
  fi
done
wait "$pid"
