#!/usr/bin/env bash
# Initial installation for a dedicated Ubuntu 24.04 VPS. No SSH keys are installed.
set -euo pipefail
cd "$(dirname "$0")"
source /etc/os-release
[[ $EUID == 0 && $ID == ubuntu && $VERSION_ID == 24.04 && $(uname -m) == x86_64 ]] ||
  { echo 'Run as root on Ubuntu 24.04 x86_64.' >&2; exit 1; }
sha256sum -c app.tar.gz.sha256
umask 022
# Keep the current SSH access path, including a non-standard local sshd port.
read -r _ _ _ port <<< "${SSH_CONNECTION:-}"
port=${port:-22}
[[ $port =~ ^[0-9]+$ && $port -gt 0 && $port -lt 65536 ]]
if [[ ! -e /opt/veyra/.env ]]; then
  if ss -H -ltn '( sport = :80 or sport = :443 or sport = :3100 or sport = :8190 )' | grep -q .; then
    echo 'A required port is occupied. Inspect existing services first.' >&2
    exit 1
  fi
fi
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends docker.io docker-compose-v2 nginx ufw fail2ban python3-systemd ca-certificates curl openssl python3-venv sudo iproute2
systemctl enable --now docker nginx
docker compose version
ufw allow "$port/tcp"
ufw allow 80/tcp
ufw allow 443/tcp
ufw default deny incoming
ufw --force enable
printf '[sshd]\nenabled = true\nbackend = systemd\nport = %s\nmaxretry = 6\nbantime = 15m\n' "$port" >/etc/fail2ban/jail.d/veyra.local
fail2ban-client -t
systemctl enable fail2ban
systemctl restart fail2ban
if [[ -L /etc/nginx/sites-enabled/default && $(readlink -f /etc/nginx/sites-enabled/default) == /etc/nginx/sites-available/default ]]; then
  unlink /etc/nginx/sites-enabled/default
fi
nginx -t
systemctl reload nginx
if ! swapon --noheadings --show | grep -q . && [[ ! -e /veyra.swap && $(df --output=avail -k / | tail -1) -gt 5242880 ]]; then
  if [[ $(findmnt -no FSTYPE /) =~ ^(ext4|xfs)$ ]]; then
    install -m 600 /dev/null /veyra.swap
    dd if=/dev/zero of=/veyra.swap bs=1M count=1024 status=none
    mkswap /veyra.swap
    if swapon /veyra.swap; then
      echo '/veyra.swap none swap sw 0 0' >> /etc/fstab
    else
      echo 'Swap unavailable on this host.' >&2
      rm -f /veyra.swap
    fi
  fi
fi
bash runtime.sh
install -m 644 veyra-{backup,renew}.{timer,service} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now veyra-backup.timer
/opt/veyra/backup.sh
if [[ -n ${1:-} ]]; then
  /opt/veyra/https.sh "$1"
else
  echo 'Local install complete. Run /opt/veyra/https.sh with your public IPv4 address or host name when ready.'
fi
