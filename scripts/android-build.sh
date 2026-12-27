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
# Room and ML Kit instantiate these classes by name before MainActivity.
# Check the finished DEX in each APK, since debug builds skip shrinking.
analyzer="$ANDROID_HOME/cmdline-tools/latest/bin/apkanalyzer"
startup_classes=(
  androidx.work.impl.WorkDatabase_Impl
  com.google.mlkit.common.internal.CommonComponentRegistrar
  com.google.mlkit.vision.digitalink.recognition.internal.DigitalInkRecognitionRegistrar
)
for apk in "$out/Whitey_${version}_android.apk" "$out/Whitey_${version}_android-32bit.apk"; do
  if [[ $("$analyzer" manifest application-id "$apk") != io.github.joshuasayo.whitey ||
        $("$analyzer" manifest debuggable "$apk") != false ]]; then
    echo "::error::$apk must be the production package with debugging disabled"
    exit 1
  fi
  manifest=$("$analyzer" manifest print "$apk")
  grep -q 'android:allowBackup="false"' <<< "$manifest"
  grep -q 'android:dataExtractionRules=' <<< "$manifest"
  grep -q 'android:fullBackupContent=' <<< "$manifest"
  grep -q 'android:usesCleartextTraffic="false"' <<< "$manifest"
  for class in "${startup_classes[@]}"; do
    code=$("$analyzer" dex code --class "$class" "$apk")
    if ! grep -Eq '^[[:space:]]*\.method public (constructor )?<init>\(\)V' <<< "$code"; then
      echo "::error::$apk is missing the public $class() constructor needed at startup"
      exit 1
    fi
    echo "Verified $class() in $apk"
  done
done
ls -l "$out"
