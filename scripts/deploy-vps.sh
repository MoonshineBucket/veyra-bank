#!/usr/bin/env bash
# The remote key is restricted to /opt/veyra/activate.sh and accepts only app archives.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../dist"
[[ $VPS_HOST =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]+$ && $VPS_PORT =~ ^[0-9]{1,5}$ ]]
sha256sum -c veyra-vps.tar.gz.sha256
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
tar -xzf veyra-vps.tar.gz -C "$temp" ./app.tar.gz ./app.tar.gz.sha256
cd "$temp"
sha256sum -c app.tar.gz.sha256
printf '%s\n' "$VPS_KEY" > key
printf '%s\n' "$VPS_KNOWN_HOSTS" > known_hosts
unset VPS_KEY VPS_KNOWN_HOSTS
{ cut -d' ' -f1 app.tar.gz.sha256; cat app.tar.gz; } |
  ssh -F /dev/null -T -p "$VPS_PORT" -i key -o BatchMode=yes -o IdentitiesOnly=yes \
    -o ConnectTimeout=20 -o ServerAliveInterval=20 -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$temp/known_hosts" "veyra-deploy@$VPS_HOST"
