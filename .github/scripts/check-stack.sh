#!/usr/bin/env bash
# Checks a running stack from outside, through the proxy: the API answers, the
# application page is served and the seeded administrator can sign in. Run from
# the directory with compose.yml, with SEED_ADMIN_PASSWORD set. The port is the one
# in compose.override.yml.
set -euo pipefail

origin=https://localhost:18443

site() { curl -sS --cacert certs/server.crt "$@"; }

# Fails unless the answer contains the text, and then shows the answer.
expect() {
  if ! grep -qF -- "$1" <<< "$2"; then
    echo "expected '$1', got: $2"
    exit 1
  fi
}

site -f --retry 30 --retry-delay 2 --retry-all-errors "$origin/api/v1/health"
echo
expect '<div id="root">' "$(site "$origin/cases")"
expect accessToken "$(site "$origin/api/v1/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"$SEED_ADMIN_PASSWORD\"}")"

docker compose ps -q | xargs docker inspect --format \
  '{{.Name}} user={{.Config.User}} read-only={{.HostConfig.ReadonlyRootfs}} drop={{.HostConfig.CapDrop}} add={{.HostConfig.CapAdd}} restarts={{.RestartCount}}'
echo 'Signed in through the proxy.'
