#!/usr/bin/env bash
# Run on macOS after prebuild and pod install. Signing happens on the owner's PC.
set -euo pipefail
cd "$(dirname "$0")/.."
export EXPO_PUBLIC_PERSONAL_IOS=1 NODE_ENV=production
out="$PWD/dist"
mkdir -p "$out"
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT

xcodebuild -workspace mobile/ios/Veyra.xcworkspace -scheme Veyra -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$stage/derived" \
  EXPO_PUBLIC_PERSONAL_IOS=1 CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  -quiet build >"$stage/build.log" 2>&1 || {
    grep -Ei 'error:|failed|not found' "$stage/build.log" | tail -50 || true
    tail -50 "$stage/build.log"
    exit 1
  }
mkdir "$stage/Payload"
mv "$stage/derived/Build/Products/Release-iphoneos/Veyra.app" "$stage/Payload/"
cd "$stage"
app=Payload/Veyra.app
info="$app/Info.plist"
test "$(plutil -extract CFBundleIdentifier raw "$info")" = com.veyra.bank.personal
test "$(plutil -extract CFBundleSupportedPlatforms.0 raw "$info")" = iPhoneOS
for permission in FaceID Camera Contacts; do
  plutil -extract "NS${permission}UsageDescription" raw "$info" >/dev/null
done
test -s "$app/main.jsbundle"
test -s "$app/Assets.car"
test ! -e "$app/embedded.mobileprovision"
test ! -e "$app/_CodeSignature"
xcrun lipo "$app/Veyra" -verify_arch arm64
file "$app/Veyra"
COPYFILE_DISABLE=1 /usr/bin/zip -qry Veyra.ipa Payload
unzip -tq Veyra.ipa
mv Veyra.ipa "$out/"
cd "$out"
shasum -a 256 Veyra.ipa | tee Veyra.ipa.sha256
