#!/usr/bin/env bash
# Can be run separately once the DNS records point to this host.
set -euo pipefail
export LC_ALL=C
domain=${1:-}
[[ $EUID == 0 ]]
[[ $domain =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ && ${#domain} -le 253 ]] ||
  { echo 'Pass a valid public DNS name (ASCII).' >&2; exit 1; }
getent ahosts "$domain" >/dev/null ||
  { echo "DNS is not ready for $domain. The app is still bound to loopback." >&2; exit 1; }
cd /opt/veyra
install -d -m 755 /var/www/veyra-acme
site=/etc/nginx/conf.d/veyra.conf
if [[ -f $site && ! -f /etc/letsencrypt/live/$domain/fullchain.pem ]]; then
  grep -Fq "server_name $domain;" "$site" ||
    { echo 'Refusing to overwrite an existing site with another domain.' >&2; exit 1; }
fi
if [[ ! -s /etc/letsencrypt/live/$domain/fullchain.pem ]]; then
  cat > "$site" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root /var/www/veyra-acme; }
    location / { return 503; }
}
EOF
  nginx -t
  systemctl reload nginx
  certbot certonly --webroot -w /var/www/veyra-acme -d "$domain" --cert-name "$domain" \
    --agree-tos --non-interactive --register-unsafely-without-email
fi
sed "s/@DOMAIN@/$domain/g" nginx.conf.in > "$site.new"
mv "$site.new" "$site"
nginx -t
systemctl reload nginx
install -d /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\nnginx -t && systemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/veyra
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/veyra
systemctl enable --now certbot.timer
curl -fsS --retry 5 --retry-all-errors --resolve "$domain:443:127.0.0.1" "https://$domain/" -o /dev/null
curl -fsS --resolve "$domain:443:127.0.0.1" "https://$domain/mobile/api/v1/demo/statement" -o /dev/null
echo "https://$domain/"
echo "EXPO_PUBLIC_API_URL=https://$domain/mobile/api/v1"
