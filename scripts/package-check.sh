#!/usr/bin/env bash
# Checks what the image ships, outside the repository: server/dist/gateway.mjs, dist/ and
# LICENSE copied to a fresh directory with no node_modules (as the Dockerfile's last stage),
# started on a tiny KB and asked the way the app asks. Run after `npm run build`.
#
#   npm run build && scripts/package-check.sh
#
# Catches a bundle that still needs a package from node_modules, an asset the page links
# but the build did not write, a version that is not the one in package.json, and a package in
# the bundles whose licence is not in third-party-notices.txt.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
PORT=${PACKAGE_CHECK_PORT:-8792}
BASE="http://127.0.0.1:$PORT"
TOKEN="package-check-token-0000" # only for this throwaway gateway

for f in server/dist/gateway.mjs dist/index.html LICENSE; do
  [ -e "$ROOT/$f" ] || { echo "missing $f: run npm run build first" >&2; exit 1; }
done

WORK=$(mktemp -d)
GATEWAY_PID=""
cleanup() {
  [ -n "$GATEWAY_PID" ] && kill "$GATEWAY_PID" 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

APP="$WORK/app"
mkdir -p "$APP"
cp "$ROOT/server/dist/gateway.mjs" "$APP/"
cp -r "$ROOT/dist" "$APP/dist"
cp "$ROOT/LICENSE" "$APP/"

KB="$WORK/kb/notes"
mkdir -p "$KB/wiki" "$KB/raw"
printf -- '---\ntitle: Alpha\ntags: [example]\n---\n# Alpha\n\nLinks to [[beta]].\n' > "$KB/wiki/alpha.md"
printf -- '---\ntitle: Beta\n---\n# Beta\n\nBack to [[alpha]].\n' > "$KB/wiki/beta.md"
printf -- '---\ntitle: Alpha source\n---\nsource text\n' > "$KB/raw/2026-01-15-alpha-5a1c7e20.md"

failed=0
check() { # check NAME COMMAND...
  if "${@:2}" > /dev/null 2>&1; then echo "ok   $1"; else echo "FAIL $1"; failed=1; fi
}

# From an empty directory, so nothing can resolve a package from the checkout
cd "$WORK"
check "gateway --help runs without node_modules" node "$APP/gateway.mjs" --help

READER_TOKEN="$TOKEN" node "$APP/gateway.mjs" --listen "127.0.0.1:$PORT" --web-dir "$APP/dist" \
  "$KB" > "$WORK/gateway.log" 2>&1 &
GATEWAY_PID=$!
for _ in $(seq 1 30); do
  curl -sf -o /dev/null "$BASE/api/health" && break
  sleep 1
done

auth=(-H "authorization: Bearer $TOKEN")
check "health" curl -sf "$BASE/api/health"
check "the API needs the token" test "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/kbs")" = 401

curl -sf "$BASE/" -o "$WORK/index.html" || true
check "serves the app" grep -q '<div id="root"' "$WORK/index.html"
# Vite writes the page's links relative (./assets/...), so it works under any path
assets=$(grep -oE '(src|href)="\.?/[^"]+"' "$WORK/index.html" | cut -d'"' -f2 | sed 's|^\./|/|' | sort -u || true)
[ -n "$assets" ] || { echo "FAIL the page links no assets"; failed=1; }
for a in $assets; do
  check "asset $a" curl -sf -o /dev/null "$BASE$a"
done

curl -sf "$BASE/third-party-notices.txt" -o "$WORK/notices.txt" || true
if node "$ROOT/scripts/notices-check.mjs" "$WORK/notices.txt"; then
  echo "ok   carries the licence of every bundled package"
else
  echo "FAIL carries the licence of every bundled package"; failed=1
fi

want=$(node -p 'require(process.argv[1]).version' "$ROOT/package.json")
check "the app is version $want" grep -rqF "\"$want\"" "$APP/dist/assets"

check "lists the KB" bash -c 'curl -sf "$@" | grep -q "\"name\":\"notes\""' _ "${auth[@]}" "$BASE/api/kbs"
check "catalogue has the pages" bash -c 'curl -sf "$@" | grep -q "Alpha"' _ "${auth[@]}" "$BASE/api/kbs/notes/catalog"
check "reads a page" bash -c 'curl -sf "$@" | grep -q "Links to"' _ "${auth[@]}" "$BASE/api/kbs/notes/page?path=wiki/alpha.md"

if [ "$failed" -ne 0 ]; then
  echo "--- gateway log" >&2
  cat "$WORK/gateway.log" >&2
  exit 1
fi
echo "package check passed"
