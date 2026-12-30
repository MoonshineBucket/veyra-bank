#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/veyra
install -d -m 700 /var/backups/veyra
archive=/var/backups/veyra/$(date -u +%Y%m%d-%H%M%S).dump
tmp=$(mktemp /var/backups/veyra/.partial.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
docker compose exec -T db pg_dump -U veyra -d veyra -Fc > "$tmp"
docker compose exec -T db pg_restore -l < "$tmp" > /dev/null
mv "$tmp" "$archive"
find /var/backups/veyra -type f -name '*.dump' -mtime +6 -delete
echo "Veyra backup saved to $archive"
