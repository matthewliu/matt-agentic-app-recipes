"""Check real Expo autolinking output without claiming a Swift compile.

Usage: python3 verify_wiring.py <output-dir> <client-dir>
"""

import json
import plistlib
import sys
from pathlib import Path

out = Path(sys.argv[1])
client = Path(sys.argv[2])
apple = json.loads((out / "autolinking-apple.json").read_text())
android = json.loads((out / "autolinking-android.json").read_text())
modules = [m for m in apple["modules"] if m["packageName"] == "contact-method-picker"]
assert len(modules) == 1, modules
assert not any(m["packageName"] == "contact-method-picker" for m in android["modules"])
assert not any(m["packageName"] == "expo-contacts" for m in apple["modules"])
module = modules[0]
assert module["swiftModuleNames"] == ["ContactMethodPicker"]
assert module["modules"] == [{"name": None, "class": "ContactMethodPickerModule"}]
assert module["pods"][0]["podName"] == "ContactMethodPicker"
provider = (out / "ExpoModulesProvider.swift").read_text()
assert "import ContactMethodPicker" in provider
assert "ContactMethodPickerModule.self" in provider
info_files = list((client / "ios").glob("*/Info.plist"))
assert len(info_files) == 1, info_files
info = plistlib.loads(info_files[0].read_bytes())
assert "NSContactsUsageDescription" not in info
for path in (client / "ios").rglob("*.entitlements"):
    entitlements = plistlib.loads(path.read_bytes())
    assert not any("contacts" in key.lower() for key in entitlements)
manifest = json.loads((client / "package.json").read_text())
dependencies = {**manifest.get("dependencies", {}), **manifest.get("devDependencies", {})}
assert "expo-contacts" not in dependencies
assert "use_expo_modules!" in (client / "ios/Podfile").read_text()
print(
    "Native wiring: iOS module/provider/pod found; Android excluded; "
    "no contacts usage key or entitlement."
)
