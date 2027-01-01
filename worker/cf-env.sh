#!/usr/bin/env bash
# Run a command with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID from the secrets file.
#
#   worker/cf-env.sh npx wrangler deploy
#   CF_ENV_PREFIX=WORK_ worker/cf-env.sh npx wrangler deploy   # WORK_CLOUDFLARE_API_TOKEN, ...
#
# Only those two lines (with the prefix, if given) are read out of the file and exported
# under the plain names wrangler expects; any other credential in it never enters this
# process. Nothing is printed.
set -euo pipefail
file="${CF_ENV_FILE:-$HOME/.secrets/cloudflare.env}"
prefix="${CF_ENV_PREFIX:-}"
case "$prefix" in ''|[A-Z0-9_]*) ;; *) echo "cf-env: bad CF_ENV_PREFIX" >&2; exit 2 ;; esac
[ -r "$file" ] || { echo "cf-env: cannot read $file" >&2; exit 1; }
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
while IFS= read -r line; do
  line="${line#export }"
  key="${line%%=*}"
  val="${line#*=}"
  val="${val%\"}"; val="${val#\"}"; val="${val%\'}"; val="${val#\'}"
  export "${key#"$prefix"}=$val"
done < <(grep -E "^(export[[:space:]]+)?${prefix}(CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID)=" "$file")
: "${CLOUDFLARE_API_TOKEN:?cf-env: ${prefix}CLOUDFLARE_API_TOKEN is not in $file}"
: "${CLOUDFLARE_ACCOUNT_ID:?cf-env: ${prefix}CLOUDFLARE_ACCOUNT_ID is not in $file}"
exec "$@"
