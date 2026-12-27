#!/usr/bin/env bash
# Run after Tauri creates the Gradle settings for this checkout.
set -euo pipefail
report="$RUNNER_TEMP/whitey-gradle.txt"
(
  cd src-tauri/gen/android
  ./gradlew --no-daemon --no-build-cache --no-configuration-cache --console=plain \
    :buildSrc:dependencies --configuration runtimeClasspath \
    :buildEnvironment :app:buildEnvironment \
    :app:dependencies --configuration arm64ReleaseRuntimeClasspath \
    :app:testArm64ReleaseUnitTest
) > "$report" 2>&1 || { tail -n 100 "$report"; exit 1; }
# Inspect Gradle's selected plugin, including transitive requests like
# "2.2.10 -> 2.4.21". A declaration alone doesn't tell us which plugin ran.
python3 - "$report" <<'PY'
import pathlib, re, sys
text = pathlib.Path(sys.argv[1]).read_text()
versions = set(re.findall(r"org\.jetbrains\.kotlin:kotlin-gradle-plugin:(?:[\d.]+ -> )?([\d.]+)", text))
print("Kotlin Gradle plugin versions:", sorted(versions))
if not versions or any(tuple(map(int, v.split("."))) < (2, 4, 20) for v in versions):
    sys.exit("Missing or outdated Kotlin Gradle plugin")
PY
grep 'BUILD SUCCESSFUL' "$report"
