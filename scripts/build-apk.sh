#!/usr/bin/env bash
# Standalone demo build for phones and the x86_64 test emulator. No Metro or production keys.
set -euo pipefail
cd "$(dirname "$0")/../mobile"
export CI=1 NODE_ENV=production EXPO_NO_TELEMETRY=1
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://127.0.0.1:8090/api/v1}"
mkdir -p ../dist
signer=$(mktemp -d)
template=expo-template-bare-minimum-56.0.38.tgz
trap 'rm -f "$signer/demo.p12" "$signer/badging.txt" "$signer/$template"; rmdir "$signer"' EXIT
# The template shipped inside expo@56.0.24 targets SDK 57. Match the actual React Native version.
(cd "$signer" && npm pack --ignore-scripts --silent expo-template-bare-minimum@56.0.38 &&
  echo "51716d0835cb0b3f9787fc72cb68758fa98bf3e09e0bdc05386eb89b74870cb0  $template" | sha256sum -c -)
pnpm exec expo prebuild --no-install --platform android --template "$signer/$template"
password=$(openssl rand -hex 24)
keytool -genkeypair -alias veyra -keyalg RSA -keysize 3072 -validity 365 -dname 'CN=Veyra Demo' \
  -storetype PKCS12 -keystore "$signer/demo.p12" -storepass "$password"
cd android
./gradlew --no-daemon --max-workers=2 :app:assembleRelease \
  -PreactNativeArchitectures=arm64-v8a,x86_64 \
  -Pandroid.injected.signing.store.file="$signer/demo.p12" \
  -Pandroid.injected.signing.store.password="$password" \
  -Pandroid.injected.signing.key.alias=veyra \
  -Pandroid.injected.signing.key.password="$password"
apk=../../dist/veyra-demo.apk
cp app/build/outputs/apk/release/app-release.apk "$apk"
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/aapt" dump badging "$apk" > "$signer/badging.txt"
badging="$signer/badging.txt"
grep -F "package: name='com.veyra.bank.demo'" "$badging"
grep 'native-code:' "$badging" | grep arm64-v8a | grep x86_64
if grep -qE 'application-debuggable|android.permission.WRITE_CONTACTS' "$badging"; then exit 1; fi
unzip -Z1 "$apk" | grep -Fx 'assets/index.android.bundle'
(cd ../../dist && sha256sum veyra-demo.apk > veyra-demo.apk.sha256)
