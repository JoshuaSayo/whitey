#!/usr/bin/env bash
# Run after Tauri creates the Gradle settings for this checkout.
# AGP 9 creates local tests for the tested build type (debug) by default.
# Inspect the shipped release classpath separately from the shared updater tests.
set -euo pipefail
# Run the real signer reader before a tag exists. PRs have only the disposable key.
if [[ "${WHITEY_UNSIGNED:-}" != 1 ]]; then
  tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*' | sort -V | tail -1)
  for apk in dist-android/*.apk; do
    "$tools/apksigner" verify --print-certs-pem "$apk" | python3 -B -c '
import sys
from scripts.verify_android_cert import RELEASE_SHA256, certificate_sha256
if certificate_sha256(sys.stdin.buffer.read()) == RELEASE_SHA256:
    sys.exit("Unexpected production signer on a CI test build")
'
    echo "Verified the development certificate format for $apk"
  done
fi
report="$RUNNER_TEMP/whitey-gradle.txt"
(
  cd src-tauri/gen/android
  ./gradlew --no-daemon --no-build-cache --no-configuration-cache --console=plain \
    :buildSrc:dependencies --configuration runtimeClasspath \
    :buildEnvironment :app:buildEnvironment \
    :app:dependencies --configuration arm64ReleaseRuntimeClasspath \
    :app:testArm64DebugUnitTest || exit 1
  ./gradlew --no-daemon --no-build-cache --no-configuration-cache --console=plain \
    :app:dependencies --configuration armReleaseRuntimeClasspath
) > "$report" 2>&1 || { tail -n 100 "$report"; exit 1; }
# Check what Gradle selected, including upgrades like "2.2.10 -> 2.4.21".
python3 - "$report" <<'PY'
import pathlib, re, sys
import xml.etree.ElementTree as ET

results = pathlib.Path("src-tauri/gen/android/app/build/test-results/testArm64DebugUnitTest")
for name, minimum in [("ApkUpdateTest", 6), ("WebViewPolicyTest", 1)]:
    suite = ET.parse(results / f"TEST-io.github.joshuasayo.whitey.{name}.xml").getroot()
    count = len(suite.findall("testcase"))
    if count < minimum or suite.findall(".//skipped"):
        sys.exit(f"{name} checks did not all run")
    print(name, count)

text = pathlib.Path(sys.argv[1]).read_text()
for abi in ["arm", "arm64"]:
    if abi + "ReleaseRuntimeClasspath -" not in text:
        sys.exit(f"Missing {abi} release classpath")
if re.search(r" FAILED$", text, re.MULTILINE):
    sys.exit("Unresolved Android dependency")

def numeric(version):
    return tuple(map(int, version.removesuffix("-jre").split(".")))

floors = pathlib.Path("src-tauri/gen/android/gradle/build-constraints.txt").read_text().splitlines()
floors += [
    "org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.20",
    "com.fasterxml.jackson.core:jackson-core:2.18.11",
    "com.fasterxml.jackson.core:jackson-databind:2.18.11",
    "com.squareup.okhttp3:okhttp:4.12.0",
    "com.squareup.okio:okio:3.6.0",
]
for coordinate in floors:
    module, minimum = coordinate.rsplit(":", 1)
    pattern = re.escape(module) + r":(?:\S+ -> )?(\S+)"
    versions = set(re.findall(pattern, text))
    print(module, sorted(versions))
    if not versions or any(numeric(v) < numeric(minimum) for v in versions):
        sys.exit("Missing or outdated Android dependency: " + module)
PY
grep 'BUILD SUCCESSFUL' "$report"
