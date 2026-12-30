#!/usr/bin/env bash
# Accept a dedicated Ed25519 PUBLIC key via stdin. Never install a general SSH shell key.
set -euo pipefail
[[ $EUID == 0 && -x /opt/veyra/activate.sh ]]
read -r type key _
[[ $type == ssh-ed25519 && $key =~ ^[A-Za-z0-9+/=]+$ ]]
printf '%s %s\n' "$type" "$key" | ssh-keygen -l -f - >/dev/null
home=/var/lib/veyra-deploy
if ! id veyra-deploy >/dev/null 2>&1; then
  useradd --system -d "$home" --shell /bin/sh veyra-deploy
fi
[[ $(getent passwd veyra-deploy | cut -d: -f6) == "$home" ]]
install -o root -g root -m 755 -d "$home" "$home/.ssh"
printf 'restrict,command="/usr/bin/sudo -n /opt/veyra/activate.sh" %s %s\n' "$type" "$key" > "$home/.ssh/authorized_keys"
chmod 644 "$home/.ssh/authorized_keys"
temp=$(mktemp)
trap 'rm -f -- "$temp"' EXIT
printf 'veyra-deploy ALL=(root) NOPASSWD: /opt/veyra/activate.sh ""\n' > "$temp"
visudo -c -f "$temp"
install -m 440 "$temp" /etc/sudoers.d/veyra-deploy
