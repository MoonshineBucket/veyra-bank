#!/usr/bin/env bash
# Run after Maven package and a Linux x64 Next.js build with VEYRA_STANDALONE=1.
set -euo pipefail
cd "$(dirname "$0")/.."
jar=$(sed -n 's|^ *- \./\(backend/target/[^:]*\.jar\):.*|\1|p' compose.yaml)
web=${1:-web}
test -s "$jar"
test -s "$web/.next/standalone/web/server.js"
test -s "$web/.next/BUILD_ID"
mkdir -p dist
stage=$(mktemp -d "$PWD/dist/package.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/app" "$stage/setup"
cp "$jar" "$stage/app/api.jar"
cp -a "$web/.next/standalone" "$stage/app/site"
cp -a "$web/public" "$stage/app/site/web/"
cp -a "$web/.next/static" "$stage/app/site/web/.next/"
mkdir -p "$stage/app/site/web/.next/cache"
# This app uses the Spring API and has no Server Actions. Never distribute
# the build-time key. Revisit this step if a build starts using actions.
node - "$stage/app/site/web/.next/server" <<'JS'
const fs = require('node:fs');
const base = process.argv[2] + '/server-reference-manifest';
const { node, edge, encryptionKey } = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
if (!encryptionKey || Object.keys(node).length || Object.keys(edge).length) {
  throw new Error('Review Next.js Server Actions before packaging this release');
}
for (const suffix of ['.json', '.js']) {
  const file = base + suffix;
  const contents = fs.readFileSync(file, 'utf8');
  if (!contents.includes(encryptionKey)) throw new Error('Unexpected Next.js manifest format');
  fs.writeFileSync(file, contents.replaceAll(encryptionKey, ''));
}
JS
if [[ -n $(find "$stage/app" \( -name '.env*' -o -name '*.pem' -o -name '*.jwk' \) -print -quit) ]]; then
  echo 'Unexpected credentials in the app directory' >&2
  exit 1
fi
# The runtime containers only need read access to these files.
tar --mode='u+rwX,go+rX,go-w' -C "$stage/app" -czf "$stage/setup/app.tar.gz" api.jar site
cp -a deploy/vps/. "$stage/setup/"
(cd "$stage/setup" && sha256sum app.tar.gz > app.tar.gz.sha256)
tar -C "$stage/setup" -czf dist/veyra-vps.tar.gz .
(cd dist && sha256sum veyra-vps.tar.gz > veyra-vps.tar.gz.sha256)
