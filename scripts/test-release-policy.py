"""Release invariants that can be checked without credentials or an Android SDK."""
import hashlib
import re
import tomllib
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "src-tauri/gen/android"
WORKFLOWS = ROOT / ".github/workflows"


class ReleasePolicy(unittest.TestCase):
    def test_parser(self):
        packages = tomllib.loads((ROOT / "src-tauri/Cargo.lock").read_text("utf-8"))["package"]
        versions = [p["version"] for p in packages if p["name"] == "serde_json"]
        self.assertTrue(versions)
        for version in versions:
            self.assertGreaterEqual(tuple(map(int, version.split("."))), (1, 0, 157))

    def test_wrapper(self):
        wrapper = ANDROID / "gradle/wrapper"
        properties = (wrapper / "gradle-wrapper.properties").read_text("utf-8").splitlines()
        self.assertIn(r"distributionUrl=https\://services.gradle.org/distributions/gradle-9.9.4-bin.zip", properties)
        self.assertIn("distributionSha256Sum=b2e9488498a2495d12f499d55c9a16fc48b1961ef051d384e13276e333de9f9b", properties)
        self.assertEqual(hashlib.sha256((wrapper / "gradle-wrapper.jar").read_bytes()).hexdigest(),
                         "621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8")

    def test_private_android_data(self):
        main = ANDROID / "app/src/main"
        app = ET.parse(main / "AndroidManifest.xml").find("application")
        ns = "{http://schemas.android.com/apk/res/android}"
        self.assertEqual(app.get(ns + "allowBackup"), "false")
        domains = {"root", "file", "database", "sharedpref", "external",
                   "device_root", "device_file", "device_database", "device_sharedpref"}
        for attr, sections in (("fullBackupContent", ["."]), ("dataExtractionRules", ["cloud-backup", "device-transfer"])):
            name = app.get(ns + attr)
            self.assertTrue(name.startswith("@xml/"))
            xml = ET.parse(main / "res" / (name[1:] + ".xml")).getroot()
            for section in sections:
                rules = xml.find(section)
                self.assertIsNotNone(rules, section)
                self.assertFalse(rules.findall("include"))
                self.assertEqual({e.get("domain") for e in rules.findall("exclude") if e.get("path") == "."}, domains)

    def test_action_pins(self):
        for path in (ROOT / ".github").rglob("*.y*ml"):
            if path.parent != WORKFLOWS and not path.name.startswith("action."):
                continue
            for ref in re.findall(r"^\s*(?:-\s+)?uses:\s+([^\s#]+)", path.read_text("utf-8"), re.M):
                if not ref.startswith("./"):
                    with self.subTest(workflow=path.name, action=ref):
                        self.assertRegex(ref, r"@[0-9a-f]{40}$")

    def test_release_only_signing(self):
        for workflow in WORKFLOWS.glob("*.yml"):
            if workflow.name == "release.yml":
                continue
            text = workflow.read_text("utf-8")
            self.assertNotIn("secrets.ANDROID_", text)
            self.assertNotIn("secrets.TAURI_SIGNING_", text)

    def test_required_provenance(self):
        release = (WORKFLOWS / "release.yml").read_text("utf-8")
        self.assertNotIn("continue-on-error: true", release)
        self.assertIn("gh attestation verify", release)
        self.assertNotIn("contents: write", release.split("jobs:", 1)[0])


if __name__ == "__main__":
    unittest.main()
