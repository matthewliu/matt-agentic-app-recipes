import ast
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
RECIPES = ROOT / "recipes"


@pytest.mark.parametrize(
    ("recipe", "expected"),
    [
        (
            "transactional-email",
            {
                "app/services/transactional_email.py",
                "tests/unit/test_transactional_email.py",
            },
        ),
        (
            "stripe-checkout",
            {
                "app/db/checkout_models.py",
                "app/db/migrations/versions/recipe_checkout.py",
                "app/routes/checkout.py",
                "app/services/checkout.py",
            },
        ),
        (
            "mobile-purchases",
            {
                "app/services/mobile_purchases.py",
                "tests/unit/test_mobile_purchases.py",
            },
        ),
        (
            "lifecycle-email",
            {
                "app/services/lifecycle_email.py",
                "tests/unit/test_lifecycle_email.py",
            },
        ),
        (
            "ai-backend",
            {
                "app/routes/recipe_ai.py",
                "app/services/recipe_ai.py",
                "tests/recipe_ai/test_recipe_ai.py",
            },
        ),
        (
            "sentry-errors",
            {
                "app/error_reporting.py",
                "app/error_reporting_check.py",
                "app/error_reporting_redaction.py",
                "tests/unit/error_reporting_support.py",
                "tests/unit/test_error_reporting.py",
                "tests/unit/test_error_reporting_capture.py",
                "tests/unit/test_error_reporting_redaction.py",
            },
        ),
    ],
)
def test_listed_recipe_has_standalone_overlay(recipe: str, expected: set[str]) -> None:
    guide = RECIPES / recipe / "RECIPE.md"
    overlay = guide.parent / "overlay"

    assert (ROOT / "README.md").read_text().count(f"({guide.relative_to(ROOT)})") == 1
    assert guide.is_file()
    for path in expected:
        assert (overlay / path).is_file(), path


def test_recipes_do_not_replace_shared_app_entry_points() -> None:
    for overlay in RECIPES.glob("**/overlay"):
        for path in (
            "app/main.py",
            "app/auth/middleware.py",
            ".env",
            "frontend/package.json",
            "pyproject.toml",
            "render.yaml",
        ):
            assert not (overlay / path).exists(), f"{overlay.parent.name}: {path}"
        assert not any(path.is_symlink() for path in overlay.rglob("*"))


def test_email_overlay_adds_no_mobile_or_campaign_files() -> None:
    overlay = RECIPES / "transactional-email" / "overlay"
    actual = {
        str(path.relative_to(overlay))
        for path in overlay.rglob("*.py")
        if path.is_file()
    }
    assert actual == {
        "app/services/transactional_email.py",
        "tests/unit/test_transactional_email.py",
    }
    assert not (overlay / "mobile").exists()


def test_every_recipe_guide_has_one_catalog_entry() -> None:
    readme = (ROOT / "README.md").read_text()
    for guide in RECIPES.glob("*/RECIPE.md"):
        assert readme.count(f"({guide.relative_to(ROOT)})") == 1, guide.parent.name


def test_recipe_overlays_own_distinct_paths() -> None:
    # A theme option is installed with the kit and the pages, so its files must not collide with
    # theirs. Options must not collide with each other either: an app that changes its option
    # keeps the old option's files until it deletes them.
    owners: dict[Path, str] = {}
    overlays = [*RECIPES.glob("*/overlay"), *RECIPES.glob("theme/options/*/overlay")]
    for overlay in overlays:
        owner = str(overlay.parent.relative_to(RECIPES))
        for file in overlay.rglob("*"):
            if not file.is_file():
                continue
            path = file.relative_to(overlay)
            assert path not in owners, f"{path}: {owners.get(path)}, {owner}"
            owners[path] = owner


def test_theme_recipe_installs_only_through_its_options() -> None:
    theme = RECIPES / "theme"
    # The recipe copies options/<id>/overlay/, never a shared overlay.
    assert not (theme / "overlay").exists()
    options = sorted(p.name for p in (theme / "options").iterdir() if p.is_dir())
    assert len(options) == 20, options
    guide = (theme / "RECIPE.md").read_text()
    for option in options:
        folder = theme / "options" / option
        assert (folder / "overlay/client/src/themes" / option / "index.ts").is_file(), option
        assert (folder / "NOTES.md").is_file(), option
        assert f"](options/{option}/NOTES.md)" in guide, f"{option}: no row in the guide"


def test_recipe_backends_use_host_adapters_for_optional_recipes() -> None:
    sources: dict[str, tuple[str, Path]] = {}
    for overlay in RECIPES.glob("*/overlay"):
        for file in (overlay / "app").rglob("*.py"):
            path = file.relative_to(overlay)
            if "migrations" in path.parts:
                continue
            module = ".".join(path.with_suffix("").parts)
            sources[module] = (overlay.parent.name, file)

    for recipe, file in sources.values():
        for node in ast.walk(ast.parse(file.read_text(), filename=str(file))):
            if isinstance(node, ast.Import):
                names = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                names = [node.module, *(f"{node.module}.{alias.name}" for alias in node.names)]
            else:
                continue
            for name in names:
                if name in sources:
                    dependency, _ = sources[name]
                    assert dependency == recipe, f"{file}: imports optional recipe {dependency}"


# The anchored lines that both phone recipes tell the person to put in client/.gitignore.
# Bootstrap writes unanchored `ios/` and `android/`, which also hide module Swift files.
ANCHORED_CLIENT_IGNORE = "/ios/\n/android/\n"


def test_anchored_client_ignore_keeps_local_native_module_sources(tmp_path: Path) -> None:
    subprocess.run(["git", "init", "--quiet", str(tmp_path)], check=True)
    (tmp_path / "client").mkdir()
    (tmp_path / "client/.gitignore").write_text(ANCHORED_CLIENT_IGNORE)
    overlays = [
        RECIPES / "expo-contact-picker" / "overlay",
        RECIPES / "mobile-purchases" / "storekit" / "overlay",
    ]
    for overlay in overlays:
        shutil.copytree(overlay / "client", tmp_path / "client", dirs_exist_ok=True)

    for path in ("client/ios/project", "client/android/project"):
        ignored = subprocess.run(["git", "check-ignore", "--quiet", path], cwd=tmp_path)
        assert ignored.returncode == 0
    sources = [
        source.relative_to(overlay).as_posix()
        for overlay in overlays
        for source in (overlay / "client" / "modules").rglob("*")
        if source.suffix in {".swift", ".podspec"}
    ]
    assert len(sources) == 4
    for path in sources:
        ignored = subprocess.run(["git", "check-ignore", "--quiet", path], cwd=tmp_path)
        assert ignored.returncode == 1, path
    for guide in (
        RECIPES / "expo-contact-picker" / "RECIPE.md",
        RECIPES / "mobile-purchases" / "storekit" / "README.md",
    ):
        assert "`/ios/`" in guide.read_text()


def test_storekit_profile_keeps_base_router_and_lists_shared_files() -> None:
    profile = RECIPES / "mobile-purchases" / "storekit"
    overlay = profile / "overlay"
    guide = (profile / "README.md").read_text()
    assert (overlay / "app/routes/storekit_purchases.py").is_file()
    assert not (overlay / "app/routes/mobile_purchases.py").exists()
    assert (overlay / "tests/unit/test_storekit.py").is_file()
    for base_overlay in RECIPES.glob("*/overlay"):
        for path in overlay.rglob("*"):
            relative = path.relative_to(overlay)
            if path.is_file() and (base_overlay / relative).is_file():
                assert f"| {base_overlay.parent.name} | `{relative.as_posix()}` |" in guide
