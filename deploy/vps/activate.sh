#!/usr/bin/env bash
# stdin = one SHA-256 line followed by a gzip tar of only api.jar and site/.
# This is also the only command accepted from the optional CI deploy key.
set -euo pipefail
umask 077
cd /opt/veyra
exec 9>/run/lock/veyra-update
flock -w 120 9
IFS= read -r -t 30 -n 65 digest
[[ $digest =~ ^[0-9a-f]{64}$ ]]
inbox=$(mktemp -d "$PWD/releases/.incoming.XXXXXXXX")
trap 'rm -rf -- "$inbox"' EXIT
timeout 300 head -c 157286401 > "$inbox/app.tar.gz"
test "$(stat -c %s "$inbox/app.tar.gz")" -le 157286400
echo "$digest  $inbox/app.tar.gz" | sha256sum -c -
release="releases/$digest"
if [[ ! -d "$release" ]]; then
  mkdir "$inbox/app"
  # Python 3.12 data_filter rejects devices and links leaving the extraction root.
  python3 - "$inbox" <<'PY'
import os, sys, tarfile
base = sys.argv[1]
with tarfile.open(os.path.join(base, "app.tar.gz"), "r:gz") as archive:
    total = 0
    for i, member in enumerate(archive):
        total += member.size
        if i >= 30000 or total > 512 * 1024**2:
            raise ValueError("Release too large")
        if member.name not in ("api.jar", "site") and not member.name.startswith("site/"):
            raise ValueError("Unexpected release entry")
        archive.extract(member, os.path.join(base, "app"), filter="data")
PY
  test -s "$inbox/app/api.jar"
  test -s "$inbox/app/site/web/server.js"
  chmod -R u+rwX,go+rX,go-w "$inbox/app"
  mv "$inbox/app" "$release"
fi

prev=$(readlink current || true)
switch_to() {
  ln -s "$1" "$inbox/link"
  mv -Tf "$inbox/link" current
}
start_app() {
  docker compose up -d --wait --wait-timeout 120 db || return 1
  docker compose up -d --no-deps --force-recreate api web || return 1
  for _ in {1..75}; do
    if curl -fs --max-time 3 http://127.0.0.1:8190/api/v1/demo/statement -o /dev/null &&
       curl -fs --max-time 3 http://127.0.0.1:3100/ -o /dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}
if [[ -n "$prev" && "$prev" != "$release" ]]; then
  ./backup.sh
fi
switch_to "$release"
if ! start_app; then
  echo 'Health check failed' >&2
  if [[ -n "$prev" && "$prev" != "$release" ]]; then
    echo 'Reactivating previous binaries. No database changes will be reverted.' >&2
    switch_to "$prev"
    start_app
  fi
  exit 1
fi
echo "Veyra ready: $digest"
if [[ -n "$prev" && "$prev" != "$release" ]]; then
  for entry in releases/*; do
    if [[ $entry =~ ^releases/[a-f0-9]{64}$ && $entry != "$prev" && $entry != "$release" ]]; then
      rm -rf -- "$entry"
    fi
  done
fi
