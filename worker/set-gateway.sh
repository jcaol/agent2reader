#!/usr/bin/env bash
# Tell the deployed Worker where the gateway is and give it the gateway's bearer token.
#
#   worker/set-gateway.sh https://gateway.example.net
#
# The token is read from READER_TOKEN_FILE (default ~/.secrets/reader-gateway-token, the file
# scripts/serve-reader.py uses) and goes to Cloudflare as a Worker secret. Nothing is printed.
# This is the step that makes the knowledge bases reachable through the public site, for
# anyone who can log in: run it only when that is what you want.
set -euo pipefail

origin="${1:?usage: $0 https://gateway-origin}"
case "$origin" in
  https://*) ;;
  *) echo "the gateway origin must start with https://" >&2; exit 2 ;;
esac
token_file="${READER_TOKEN_FILE:-$HOME/.secrets/reader-gateway-token}"
# Not made here: it must be the token the gateway runs with.
[ -r "$token_file" ] && [ -s "$token_file" ] || {
  echo "no gateway token in $token_file: write the gateway's READER_TOKEN there (chmod 600), or name its file with READER_TOKEN_FILE; scripts/serve-reader.py makes one" >&2
  exit 1
}
here="$(cd "$(dirname "$0")" && pwd)"

node -e '
const fs = require("node:fs");
const [origin, file] = process.argv.slice(1);
process.stdout.write(JSON.stringify({ GATEWAY_ORIGIN: origin.replace(/\/+$/, ""), GATEWAY_TOKEN: fs.readFileSync(file, "utf8").trim() }));
' "$origin" "$token_file" |
  WRANGLER_SEND_METRICS=false "$here/cf-env.sh" npx wrangler secret bulk --config "$here/wrangler.jsonc" > /dev/null

echo "the Worker now reads from the gateway at $origin"
