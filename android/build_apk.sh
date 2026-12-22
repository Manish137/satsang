#!/usr/bin/env bash
set -euo pipefail

ROOT="/home/antigravity/satsang"
SDK="/opt/android-sdk"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
APP_SRC="$ROOT/android/app/src/main"
BUILD="$ROOT/android/build-direct"
DIST="$ROOT/dist"
KEYSTORE="${SATSANG_KEYSTORE:-/home/antigravity/.satsang-keys/satsang-release.jks}"
KEY_PASS="${SATSANG_KEY_PASS:-SatsangPeace2026!}"
VERSION_CODE="${1:-1}"
VERSION_NAME="${2:-1.0.0}"

if [[ ! -f "$KEYSTORE" ]]; then
  echo "ERROR: Release keystore not found at $KEYSTORE" >&2
  exit 1
fi

rm -rf "$BUILD" "$APP_SRC/assets"
mkdir -p "$BUILD/res-compiled" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$DIST" "$APP_SRC/assets"

# 1. Sync latest web app + verified catalog into Android APK assets
cp -r "$ROOT/web/"* "$APP_SRC/assets/"

# 2. Compile Android resources with aapt2
"$BT/aapt2" compile --dir "$APP_SRC/res" -o "$BUILD/res-compiled/resources.zip"

# 3. Link resources + assets into unsigned base APK
"$BT/aapt2" link \
  -o "$BUILD/base-unsigned.apk" \
  -I "$PLATFORM" \
  --manifest "$APP_SRC/AndroidManifest.xml" \
  -A "$APP_SRC/assets" \
  --java "$BUILD/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 35 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  "$BUILD/res-compiled/resources.zip"

# 4. Compile Java source -> bytecode (Java 17 target for Android d8)
javac --release 17 \
  -classpath "$PLATFORM" \
  -d "$BUILD/classes" \
  "$BUILD/gen/com/satsang/artofliving/R.java" \
  "$APP_SRC/java/com/satsang/artofliving/MainActivity.java"

# 5. Convert bytecode -> Dalvik DEX with d8
"$BT/d8" --release --min-api 26 --lib "$PLATFORM" --output "$BUILD/dex" \
  $(find "$BUILD/classes" -name '*.class')

# 6. Package classes.dex into APK
python3 - "$BUILD/base-unsigned.apk" "$BUILD/dex/classes.dex" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "a", compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(sys.argv[2], "classes.dex")
PY

# 7. Zipalign (4-byte alignment required on Android 11+ / Google Pixel)
"$BT/zipalign" -f -v 4 "$BUILD/base-unsigned.apk" "$BUILD/aligned.apk" >/dev/null

# 8. Sign with release keystore (v1 + v2 + v3 schemes)
OUT_APK="$DIST/Satsang-v${VERSION_NAME}-signed.apk"
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias satsang \
  --ks-pass "pass:$KEY_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD/aligned.apk"

# 9. Verify signature & dump badging
"$BT/apksigner" verify --verbose --print-certs "$OUT_APK"
echo "--- AAPT2 BADGING ---"
"$BT/aapt2" dump badging "$OUT_APK" | head -20
ls -lh "$OUT_APK"
