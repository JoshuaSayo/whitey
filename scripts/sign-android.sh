#!/usr/bin/env bash
# Only the signing job receives the stable key. Gradle and npm never see it.
set -euo pipefail
set +x
umask 077
dir=${1:?expected a directory with the two unsigned APKs}
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*' | sort -V | tail -1)
key=$(mktemp "$RUNNER_TEMP/whitey-key.XXXXXXXX")
trap 'rm -f -- "$key"' EXIT
printf '%s' "$KEYSTORE_B64" | tr -d '\r\n ' | base64 -d > "$key"
unset KEYSTORE_B64
KEYSTORE_PASSWORD=$(printf %s "$KEYSTORE_PASSWORD" | tr -d '\r\n')
KEY_ALIAS=$(printf %s "$KEY_ALIAS" | tr -d '\r\n')
export KEYSTORE_PASSWORD
for suffix in android.apk android-32bit.apk; do
  file="$dir/Whitey_${VERSION}_$suffix"
  test -f "$file"
  "$tools/zipalign" -c -P 16 4 "$file"
  "$tools/apksigner" sign --ks "$key" --ks-key-alias "$KEY_ALIAS" \
    --ks-pass env:KEYSTORE_PASSWORD --key-pass env:KEYSTORE_PASSWORD \
    --v4-signing-enabled false "$file"
  "$tools/apksigner" verify --print-certs-pem "$file" | python3 scripts/verify_android_cert.py
  echo "Verified the release signature of $file"
done
