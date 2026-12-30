#!/usr/bin/env bash
# HTTP-01 works for a public IP on this host or a DNS name pointing to it.
set -euo pipefail
export LC_ALL=C
host=${1:-}
[[ $EUID == 0 ]]
if [[ $host =~ ^[0-9.]+$ ]]; then
  python3 - "$host" <<'PY'
import ipaddress, json, subprocess, sys
ip = ipaddress.IPv4Address(sys.argv[1])
local = json.loads(subprocess.check_output(["ip", "-j", "-4", "addr", "show"]))
if not ip.is_global or ip.is_multicast or not any(
    info.get("local") == str(ip) for link in local for info in link["addr_info"]
):
    sys.exit("Use a public IPv4 address assigned to this server.")
PY
  identifiers=(--ip-address "$host" --preferred-profile shortlived)
elif [[ $host =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ && ${#host} -le 253 ]]; then
  getent ahosts "$host" >/dev/null || { echo "DNS is not ready for $host" >&2; exit 1; }
  identifiers=(-d "$host")
else
  echo 'Pass your public IPv4 address or DNS name.' >&2
  exit 1
fi

cd /opt/veyra
install -d -m 755 /var/www/veyra-acme
site=/etc/nginx/conf.d/veyra.conf
if [[ -f $site ]]; then
  grep -Fq "server_name $host;" "$site" ||
    { echo 'Refusing to overwrite an existing site for a different host.' >&2; exit 1; }
fi
if [[ ! -x acme/bin/certbot ]]; then
  python3 -m venv acme
  acme/bin/pip --disable-pip-version-check install --no-cache-dir 'certbot==5.12.1'
fi

if [[ ! -s /etc/letsencrypt/live/$host/fullchain.pem ]]; then
  cat > "$site" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $host;
    location ^~ /.well-known/acme-challenge/ { root /var/www/veyra-acme; }
    location / { return 503; }
}
EOF
  nginx -t
  systemctl reload nginx
  acme/bin/certbot certonly --webroot -w /var/www/veyra-acme "${identifiers[@]}" --cert-name "$host" \
    --agree-tos --non-interactive --register-unsafely-without-email
fi
sed "s/@DOMAIN@/$host/g" nginx.conf.in > "$site.new"
mv "$site.new" "$site"
nginx -t
systemctl reload nginx
printf 'VEYRA_CERT_NAME=%s\n' "$host" > certificate.env
systemctl daemon-reload
systemctl enable --now veyra-renew.timer
for path in / /mobile/api/v1/demo/statement; do
  curl -fsS --noproxy '*' --retry 5 --retry-all-errors --connect-to "$host:443:127.0.0.1:443" "https://$host$path" -o /dev/null
done
echo "https://$host/"
echo "EXPO_PUBLIC_API_URL=https://$host/mobile/api/v1"
