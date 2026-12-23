"""Demo photos in the page and theme recipes carry credits and keep the face exclusions.

tools/frontend-harness/scripts/stage-photos.mjs writes the photos. Each CREDITS.md
credits the photographer and the source of every photo.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RECIPES = ROOT / "recipes"
NOTICE = (
    "Photos from Unsplash, through picsum. "
    "Each row names the photographer and the source link."
)
# Source photos that show identifiable faces. No recipe may use them.
EXCLUDED = {"m30", "m42"}
LAUNCH_LINE = (
    "Demo photos are for previews only; replace them, or set USE_PHOTOS false, "
    "before you launch an app."
)
ROW = re.compile(r"^\| `([^`]+)` \| (\w+) \| [^|]+ \| (https://\S+) \|$", re.M)


def demo_folders() -> list[Path]:
    return sorted(p for p in RECIPES.glob("*/overlay/**/assets/demo/*") if p.is_dir())


def theme_folders() -> list[Path]:
    """Band and cover photos: recipes/theme/options/<id>/overlay/client/assets/themes/<id>/."""
    folders = RECIPES.glob("theme/options/*/overlay/**/assets/themes/*")
    return sorted(p for p in folders if p.is_dir())


def photo_folders() -> list[Path]:
    return demo_folders() + theme_folders()


def test_every_photo_folder_belongs_to_its_recipe_and_has_credits() -> None:
    assert demo_folders(), "no demo photo folders found"
    assert theme_folders(), "no theme photo folders found"
    for folder in photo_folders():
        parts = folder.relative_to(RECIPES).parts
        if folder.parent.name == "themes":
            assert parts[:3] == ("theme", "options", folder.name), folder
        else:
            assert parts[0] == f"page-{folder.name}", folder
        credits = folder / "CREDITS.md"
        assert credits.is_file(), folder
        assert NOTICE in credits.read_text(), credits


def test_every_theme_option_has_a_band_and_a_cover() -> None:
    options = sorted(p.name for p in (RECIPES / "theme" / "options").iterdir() if p.is_dir())
    assert [f.name for f in theme_folders()] == options
    expected = ["CREDITS.md", "band.webp", "cover.webp"]
    for folder in theme_folders():
        assert sorted(p.name for p in folder.iterdir()) == expected, folder


def test_every_photo_is_credited_and_no_excluded_source_is_used() -> None:
    for folder in photo_folders():
        credits = (folder / "CREDITS.md").read_text()
        rows = {name: source for name, source, _ in ROW.findall(credits)}
        files = sorted(p.name for p in folder.iterdir() if p.name != "CREDITS.md")
        assert files == sorted(rows), folder
        assert not EXCLUDED & set(rows.values()), folder


def test_photo_modules_load_only_files_that_exist() -> None:
    modules = sorted(RECIPES.glob("page-*/overlay/client/src/pages/*/photos.ts"))
    modules += sorted(RECIPES.glob("theme/options/*/overlay/client/src/themes/*/photos.ts"))
    assert modules, "no photos.ts found"
    for module in modules:
        for rel in re.findall(r"require\('([^']+)'\)", module.read_text()):
            assert (module.parent / rel).resolve().is_file(), f"{module}: {rel}"


def test_recipes_with_photos_say_how_to_turn_them_off() -> None:
    for folder in photo_folders():
        guide = RECIPES / folder.relative_to(RECIPES).parts[0] / "RECIPE.md"
        assert LAUNCH_LINE in guide.read_text(), guide
