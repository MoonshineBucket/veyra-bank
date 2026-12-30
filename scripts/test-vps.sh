#!/usr/bin/env bash
# Run only on a fresh, disposable GitHub-hosted Linux runner.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $RUNNER_ENVIRONMENT == github-hosted ]]
cd "$(dirname "$0")/.."
scripts=$PWD/scripts
tmp=$(mktemp -d)
tar -xzf dist/veyra-vps.tar.gz -C "$tmp"
cd "$tmp"
for file in *.sh; do bash -n "$file"; done
finish() {
  result=$?
  if [[ $result != 0 ]]; then
    sudo docker compose --project-directory /opt/veyra logs --tail 60 api web db || true
    docker logs --tail 15 veyra-https || true
  fi
  docker rm -f veyra-https >/dev/null 2>&1 || true
  sudo docker compose --project-directory /opt/veyra down || true
}
trap finish EXIT
sudo bash runtime.sh
sudo docker compose --project-directory /opt/veyra exec -T web node -e '
  const key = process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY;
  if (!key || Buffer.from(key, "base64").length !== 32) throw new Error("Missing runtime key");
  if (require("./.next/server/server-reference-manifest.json").encryptionKey)
    throw new Error("Next.js build key in VPS package");
'
mkdir -p cert conf
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=127.0.0.1' \
  -addext 'subjectAltName=IP:127.0.0.1' -keyout cert/privkey.pem -out cert/fullchain.pem 2>/dev/null
sed 's/@DOMAIN@/127.0.0.1/g' nginx.conf.in > conf/veyra.conf
docker run -d --name veyra-https --network host \
  -v "$PWD/conf:/etc/nginx/conf.d:ro" -v "$PWD/cert:/etc/letsencrypt/live/127.0.0.1:ro" nginx:stable-alpine
curl -fsS --cacert cert/fullchain.pem --retry 10 --retry-connrefused --retry-delay 1 https://127.0.0.1/ -o /dev/null
python3 "$scripts/check-vps.py" 127.0.0.1 cert/fullchain.pem
sudo /opt/veyra/backup.sh
sudo docker compose --project-directory /opt/veyra exec -T db psql -U postgres -Atc \
  "select rolsuper from pg_roles where rolname='veyra'" | grep -x f
echo "VPS smoke test passed"
