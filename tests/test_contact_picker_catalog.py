from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RECIPE = ROOT / "recipes" / "expo-contact-picker"


def test_contact_picker_overlay_is_client_only() -> None:
    actual = {
        str(path.relative_to(RECIPE / "overlay"))
        for path in (RECIPE / "overlay").rglob("*")
        if path.is_file()
    }
    assert actual == {
        "client/src/app/(app)/contacts.tsx",
        "client/src/contact-picker/ContactPicker.tsx",
        "client/src/contact-picker/logic.ts",
        "client/src/contact-picker/native.ts",
        "client/src/contact-picker/client.ts",
        "client/src/contact-picker/index.ts",
        "client/modules/contact-method-picker/package.json",
        "client/modules/contact-method-picker/expo-module.config.json",
        "client/modules/contact-method-picker/index.ts",
        "client/modules/contact-method-picker/ios/ContactMethodPicker.podspec",
        "client/modules/contact-method-picker/ios/ContactMethodPickerModule.swift",
        "client/tests/contact-picker.test.ts",
        "client/tests/contact-picker-ui.test.native.tsx",
    }
    assert (RECIPE / "RECIPE.md").is_file()
    assert (RECIPE / "checks/verify.sh").is_file()
    assert "(recipes/expo-contact-picker/RECIPE.md)" in (ROOT / "README.md").read_text()
