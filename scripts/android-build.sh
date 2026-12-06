#!/usr/bin/env bash
# Builds the two Android APKs that each release carries and names them:
#   <out>/Whitey_<version>_android.apk        64-bit ARM phones (arm64-v8a), nearly all phones
#   <out>/Whitey_<version>_android-32bit.apk  older 32-bit ARM phones (armeabi-v7a)
# One APK per CPU type keeps the download small: a universal APK carries Whitey and
# Google's handwriting reader (ML Kit) four times over. Intel (x86) builds are left
# out; they only run on PC emulators. See docs/DECISIONS.md D24.
# The update pop-up (src/platform/android-update.ts) picks between the two names.
set -euo pipefail
out="${1:?usage: scripts/android-build.sh <output folder>}"
# The runner image sets ANDROID_NDK_LATEST_HOME as a shell variable (not in the env context).
export NDK_HOME="${NDK_HOME:-${ANDROID_NDK_LATEST_HOME:-$ANDROID_HOME/ndk/$(ls "$ANDROID_HOME/ndk" | sort -V | tail -1)}}"
echo "NDK: $NDK_HOME"
npx tauri android build --apk --split-per-abi --target aarch64 armv7

version=$(node -p "require('./package.json').version")
apks=src-tauri/gen/android/app/build/outputs/apk
mkdir -p "$out"
pick() {
  # Gradle names the flavour folders after the CPU type: arm64/ and arm/.
  local found
  found=$(find "$apks/$1/release" -maxdepth 1 -name '*.apk' | head -1)
  if [ -z "$found" ]; then
    echo "::error::No $1 APK was built. Found: $(find "$apks" -name '*.apk' | tr '\n' ' ')"
    exit 1
  fi
  cp "$found" "$out/$2"
}
pick arm64 "Whitey_${version}_android.apk"
pick arm "Whitey_${version}_android-32bit.apk"
ls -l "$out"
