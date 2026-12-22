#!/usr/bin/env bash
# Does what the installation guide asks of a person: copies .env.example to .env,
# generates the secrets and puts a certificate in place. Run in the directory
# with compose.yml. The settings a release does not have are left out, so it
# works for older ones too.
set -euo pipefail

cp .env.example .env
fill() {
  sed "s/^$1=.*/$1=$2/" .env > .env.new
  mv .env.new .env
}

fill PUBLIC_HOST localhost
for secret in POSTGRES_PASSWORD APP_DB_PASSWORD JWT_ACCESS_SECRET JWT_REFRESH_SECRET TOTP_ENCRYPTION_KEY; do
  fill "$secret" "$(openssl rand -hex 32)"
done

mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=localhost' \
  -addext 'subjectAltName=DNS:localhost' \
  -keyout certs/server.key -out certs/server.crt 2> /dev/null
