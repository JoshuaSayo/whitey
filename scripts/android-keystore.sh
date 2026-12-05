#!/usr/bin/env bash
# Writes src-tauri/gen/android/keystore.properties (git-ignored) from CI secrets so
# release APKs are signed with Whitey's Android key. Without the secrets the build
# falls back to the debug key (fine for testing; see docs/ANDROID.md).
set -euo pipefail
if [ -z "${KEYSTORE_B64:-}" ] || [ -z "${KEYSTORE_PASSWORD:-}" ] || [ -z "${KEY_ALIAS:-}" ]; then
  if [ "${REQUIRE_KEYSTORE:-}" = "1" ]; then
    echo "::error::Add the ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD and ANDROID_KEY_ALIAS secrets (see docs/ANDROID.md)."
    exit 1
  fi
  echo "::warning::Android signing secrets are not set: this APK is signed with a throwaway debug key."
  exit 0
fi
# Secrets set from a Windows shell can carry a trailing CR/LF.
KEYSTORE_PASSWORD=$(printf %s "$KEYSTORE_PASSWORD" | tr -d '\r\n')
KEY_ALIAS=$(printf %s "$KEY_ALIAS" | tr -d '\r\n')
dir="$RUNNER_TEMP/android-signing"
mkdir -p "$dir"
printf %s "$KEYSTORE_B64" | tr -d '\r\n ' | base64 -d > "$dir/whitey-android.jks"
cat > src-tauri/gen/android/keystore.properties <<PROPS
storeFile=$dir/whitey-android.jks
keyAlias=$KEY_ALIAS
password=$KEYSTORE_PASSWORD
PROPS
echo "Signing with the Whitey Android key (alias $KEY_ALIAS)."
