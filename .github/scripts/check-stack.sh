#!/usr/bin/env bash
# Checks a running stack from outside, through the proxy: the API answers, the
# application page is served and the seeded administrator can sign in. Run from
# docker/, with SEED_ADMIN_PASSWORD set.
set -euo pipefail

site() { curl -sS --cacert certs/server.crt "$@"; }

# Fails unless the answer contains the text, and then shows the answer.
expect() {
  if ! grep -qF -- "$1" <<< "$2"; then
    echo "expected '$1', got: $2"
    exit 1
  fi
}

site -f --retry 30 --retry-delay 2 --retry-all-errors https://localhost/api/v1/health
echo
expect '<div id="root">' "$(site https://localhost/cases)"
expect accessToken "$(site https://localhost/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"$SEED_ADMIN_PASSWORD\"}")"

docker compose ps -q | xargs docker inspect --format \
  '{{.Name}} user={{.Config.User}} read-only={{.HostConfig.ReadonlyRootfs}} drop={{.HostConfig.CapDrop}} add={{.HostConfig.CapAdd}} restarts={{.RestartCount}}'
echo 'Signed in through the proxy.'
