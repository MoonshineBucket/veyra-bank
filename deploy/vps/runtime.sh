#!/usr/bin/env bash
# Shared by the dedicated server installer and the temporary GitHub Actions VM.
set -euo pipefail
cd "$(dirname "$0")"
sha256sum -c app.tar.gz.sha256
install -d -m 700 /opt/veyra /opt/veyra/releases
install -d -m 700 -o 10001 -g 10001 /opt/veyra/push
install -m 644 compose.yaml nginx.conf.in init.sql /opt/veyra/
install -m 700 activate.sh backup.sh https.sh /opt/veyra/
if [[ ! -f /opt/veyra/.env ]]; then
  (umask 077; printf 'DB_ADMIN_PASSWORD=%s\nDB_PASSWORD=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" >/opt/veyra/.env)
fi
if ! grep -q '^NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=' /opt/veyra/.env; then
  key=$(openssl rand -base64 32)
  printf 'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=%s\n' "$key" >>/opt/veyra/.env
fi
(cd /opt/veyra && docker compose config -q && docker compose pull)
{ cut -d' ' -f1 app.tar.gz.sha256; cat app.tar.gz; } | /opt/veyra/activate.sh
