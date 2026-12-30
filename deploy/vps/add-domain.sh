#!/usr/bin/env bash
# Add a second HTTPS host to a Veyra IPv4 installation. Run as root on the VPS.
set -euo pipefail
export LC_ALL=C
umask 022
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $EUID == 0 && ( $# == 1 || ( $# == 2 && ${2:-} == --www ) ) ]] ||
  fail 'Usage: sudo bash add-domain.sh example.org [--www]'
domain=$1
[[ $domain =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ && ${#domain} -le 253 ]] ||
  fail 'Expected a lowercase DNS name without protocol, port or path.'
names=("$domain")
if [[ ${2:-} == --www ]]; then
  [[ $domain != www.* && ${#domain} -le 249 ]] || fail 'Pass the root domain with --www.'
  names+=("www.$domain")
fi
cd /opt/veyra
exec 9>/run/lock/veyra-add-domain.lock
flock -n 9 || fail 'Another domain setup is already running.'
ip=$(sed -n 's/^VEYRA_CERT_NAME=//p' certificate.env)
site=/etc/nginx/conf.d/veyra.conf
# IP clients often omit SNI. Load the IP site first so it keeps the default certificate.
extra=/etc/nginx/conf.d/zz-veyra-domain.conf
units=/etc/systemd/system
unit=veyra-domain-renew
webroot=/var/www/veyra-acme
[[ -x acme/bin/certbot && -d $webroot && $ip =~ ^[0-9.]+$ ]] ||
  fail 'An existing Veyra IP installation with HTTPS is required.'
cmp -s "$site" <(sed "s/@DOMAIN@/$ip/g" nginx.conf.in) ||
  fail 'The IP site differs from the Veyra template. No changes made.'
systemctl is-active --quiet nginx || fail 'Check Nginx.'
systemctl is-active --quiet veyra-renew.timer || fail 'Check the original renewal timer.'
nginx -t
python3 - "$ip" "${names[@]}" <<'PY'
import ipaddress, json, socket, sys
from urllib.request import Request, urlopen

def public_addresses(name):
    # Ubuntu can resolve its own hostname to 127.0.1.1 via /etc/hosts or
    # systemd-resolved. Check the actual A and AAAA records before issuing.
    for resolver in ("https://dns.google/resolve", "https://cloudflare-dns.com/dns-query"):
        addresses = set()
        try:
            for kind in ("A", "AAAA"):
                url = f"{resolver}?name={name}.&type={kind}"
                request = Request(url, headers={"Accept": "application/dns-json"})
                with urlopen(request, timeout=8) as response:
                    result = json.load(response)
                if result.get("Status") != 0 or result.get("TC"):
                    raise ValueError(f"{kind} lookup failed for {name}")
                for record in result.get("Answer", []):
                    if record["type"] in (1, 28):
                        addresses.add(str(ipaddress.ip_address(record["data"])))
            return addresses
        except (OSError, ValueError, KeyError) as error:
            print(f"DNS check via {resolver} failed: {error}", file=sys.stderr)
    sys.exit(f"Cannot verify public DNS for {name}. Retry later.")

expected = str(ipaddress.IPv4Address(sys.argv[1]))
for name in sys.argv[2:]:
    try:
        found = {item[4][0] for item in socket.getaddrinfo(name, 80, type=socket.SOCK_STREAM)}
    except OSError as error:
        sys.exit(f"DNS is not ready for {name}: {error}. Retry later.")
    loopback = {addr for addr in found if ipaddress.ip_address(addr).is_loopback}
    if loopback and not (found - loopback - {expected}):
        print(f"Local hostname mapping for {name}: {sorted(loopback)}. Verifying public DNS.")
        found = public_addresses(name)
    if found != {expected}:
        sys.exit(f"DNS for {name} must point only to {expected}. Found: {sorted(found)}. Check A and AAAA.")
    print(f"DNS OK: {name} -> {expected}")
PY

# The original IP file owns the shared map and request limits. Only clone its
# virtual hosts, so the two names share limits without redefining Nginx zones.
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
sed -n '/^server {$/,$p' nginx.conf.in | sed "s/@DOMAIN@/$domain/g" > "$work/site"
[[ $(grep -Fc "server_name $domain;" "$work/site") == 2 ]] || fail 'Unsupported Nginx template.'
if (( ${#names[@]} == 2 )); then
  # Serve the ACME challenge on both names, then redirect to one fixed origin.
  cat >> "$work/site" <<EOF

server {
    listen 80;
    listen [::]:80;
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name www.$domain;
    ssl_certificate /etc/letsencrypt/live/$domain/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$domain/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    server_tokens off;
    access_log off;
    location ^~ /.well-known/acme-challenge/ { root /var/www/veyra-acme; }
    location / { return 308 https://$domain\$request_uri; }
}
EOF
fi
sed "s|^EnvironmentFile=/opt/veyra/certificate.env$|Environment=VEYRA_CERT_NAME=$domain|" \
  "$units/veyra-renew.service" > "$work/service"
grep -Fxq "Environment=VEYRA_CERT_NAME=$domain" "$work/service" || fail 'Unexpected renewal service.'
cat > "$work/timer" <<'UNIT'
[Unit]
Description=Check the Veyra domain certificate twice daily

[Timer]
OnCalendar=*-*-* 02,14:10:00 UTC
Persistent=true
RandomizedDelaySec=900

[Install]
WantedBy=timers.target
UNIT

# Nginx may briefly serve the previous certificate during a graceful reload.
# Keep verification enabled on every retry and report the final curl result.
probe_https() {
  local host=$1 path=$2 format=${3:-}
  curl --noproxy '*' -fs --max-time 12 --retry 4 --retry-all-errors \
    --connect-to "$host:443:127.0.0.1:443" "https://$host$path" -o /dev/null \
    -w "$format"'%{onerror}%{stderr}HTTPS check failed for %{url_effective} (curl %{exitcode}): %{errormsg}\n'
}

check_site() {
  local host=$1 path
  for path in / /mobile/api/v1/demo/statement; do
    probe_https "$host" "$path" || return 1
  done
}
check_site "$ip"
files=("$extra" "$units/$unit.service" "$units/$unit.timer")
sources=("$work/site" "$work/service" "$work/timer")
for i in 0 1 2; do
  file=${files[i]}
  if [[ -e $file || -L $file ]]; then
    [[ ! -L $file ]] && cmp -s "${sources[i]}" "$file" || fail "Refusing to overwrite $file"
  fi
done

# The original default HTTP virtual host already serves the ACME webroot.
# Avoid changing the working site until the CA has issued the new certificate.
identifiers=()
for name in "${names[@]}"; do identifiers+=(-d "$name"); done
acme/bin/certbot certonly --webroot -w "$webroot" --non-interactive \
  --keep-until-expiring --cert-name "$domain" "${identifiers[@]}"
created=()
started=0
rollback() {
  local result=$?
  set +e
  if (( result != 0 )); then
    if (( started )); then systemctl disable --now "$unit.timer"; fi
    for file in "${created[@]}"; do rm -f -- "$file"; done
    systemctl daemon-reload
    nginx -t && systemctl reload nginx
    echo 'Domain setup failed. The original IP configuration was preserved.' >&2
  fi
  rm -rf -- "$work"
  exit "$result"
}
trap rollback EXIT
for i in 0 1 2; do
  file=${files[i]}
  if [[ ! -e $file ]]; then
    created+=("$file")
    install -m 644 "${sources[i]}" "$file"
  fi
done
nginx -t
systemctl daemon-reload
systemctl reload nginx
echo 'Waiting for Nginx to serve the new certificate...'
check_site "$domain"
check_site "$ip"
if (( ${#names[@]} == 2 )); then
  redirect=$(probe_https "www.$domain" '/test?check=1' '%{http_code} %{redirect_url}')
  [[ $redirect == "308 https://$domain/test?check=1" ]] || fail 'Unexpected HTTPS redirect for www.'
fi
echo "HTTPS OK: ${names[*]} (site and mobile API on $domain)"
if ! systemctl is-enabled --quiet "$unit.timer"; then started=1; fi
systemctl enable --now "$unit.timer"
systemctl is-active --quiet "$unit.timer"
printf 'https://%s/\nEXPO_PUBLIC_API_URL=https://%s/mobile/api/v1\n' "$domain" "$domain"
