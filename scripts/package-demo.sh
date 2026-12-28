#!/usr/bin/env bash
# Package the verified builds and the manifests needed by pnpm and Docker Compose.
set -euo pipefail
cd "$(dirname "$0")/.."
jar=$(sed -n 's|^ *- \./\(backend/target/[^:]*\.jar\):.*|\1|p' compose.yaml)
test -s "$jar"
test -s web/.next/BUILD_ID
test -s mobile/dist/metadata.json
mkdir -p dist
tar -czf dist/veyra-demo.tar.gz \
  --exclude='web/.next/cache' --exclude='web/.next/dev' --exclude='web/.next/trace*' \
  compose.yaml "$jar" package.json pnpm-workspace.yaml pnpm-lock.yaml \
  packages/api-client/package.json packages/api-client/src \
  mobile/package.json mobile/dist \
  web/package.json web/next.config.ts web/tsconfig.json web/public web/.next \
  docs/run-demo.md
