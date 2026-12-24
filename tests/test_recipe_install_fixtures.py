"""Keep the recipe install fixtures complete, documented, and in step with the catalog."""

import importlib.util
import json
import re
import shutil
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
RECIPES = sorted(
    path.name for path in (ROOT / "recipes").iterdir() if (path / "RECIPE.md").is_file()
)
FIXTURES = ROOT / "tests" / "recipe_install"
WORKFLOW = ROOT / ".github" / "workflows" / "recipe-install.yml"
PUBLIC_BOOTSTRAP = "matthewliu/matt-agentic-app-bootstrap"
# A recipe has either a full fixture (install.toml) or a pending entry (pending.toml).
PENDING = [name for name in RECIPES if (FIXTURES / name / "pending.toml").is_file()]
READY = [name for name in RECIPES if name not in PENDING]
COMPOSITIONS = sorted(
    entry.parent.name for entry in FIXTURES.glob("*/install.toml")
    if entry.parent.name not in RECIPES
)
PLACEHOLDERS = {"", "tbd", "todo", "unknown", "n/a", "none", "pending"}


def ready_in_readme() -> list[str]:
    """Recipes in the README "## Recipes" table, which labels a recipe ready."""
    text = (ROOT / "README.md").read_text()
    section = text.split("\n## Recipes\n", 1)[1].split("\n## ", 1)[0]
    return re.findall(r"\(recipes/([a-z0-9-]+)/RECIPE\.md\)", section)


def pending_problems(entry: dict) -> list[str]:
    """Return what is missing from a pending.toml entry."""
    problems = []
    for key in ("reason", "blocker"):
        value = entry.get(key)
        words = re.findall(r"[a-z0-9/]+", value.lower()) if isinstance(value, str) else []
        if not words or all(word in PLACEHOLDERS for word in words):
            problems.append(f"{key} is missing or a placeholder")
        elif len(value.split()) < 4:
            problems.append(f"{key} must name the cause in at least four words")
    return problems


def fixture(recipe: str) -> dict:
    return tomllib.loads((FIXTURES / recipe / "install.toml").read_text())


def patches(recipe: str) -> list[Path]:
    """Find the recorded patch and any unexpected host variants."""
    return sorted((FIXTURES / recipe).glob("host*.patch"))


def patched_files(recipe: str) -> list[str]:
    files = []
    for patch in patches(recipe):
        files += re.findall(r"^diff --git a/(\S+) b/\S+$", patch.read_text(), flags=re.MULTILINE)
    return files


def matrix_entries() -> list[str]:
    return sorted(f"{name}@{host}" for name in (*READY, *COMPOSITIONS)
                  for host in fixture(name)["hosts"])


def test_bootstrap_pin_is_a_full_commit() -> None:
    pin = tomllib.loads((FIXTURES / "bootstrap.toml").read_text())
    assert re.fullmatch(r"[0-9a-f]{40}", pin["sha"])
    assert pin["slug"] and pin["description"]
    assert pin["repository"] == PUBLIC_BOOTSTRAP

    harness_pin_path = ROOT / "tools/frontend-harness/host/PIN.json"
    harness_pin = json.loads(harness_pin_path.read_text())
    assert harness_pin["bootstrap_commit"] == pin["sha"], "sync the harness host to the install pin"


def workflow_jobs() -> dict[str, str]:
    """Split the workflow's ``jobs:`` section into job name and job text (no YAML parser in CI)."""
    jobs = WORKFLOW.read_text().split("\njobs:\n", 1)[1]
    parts = re.split(r"^  ([A-Za-z0-9_-]+):\n", jobs, flags=re.MULTILINE)
    return dict(zip(parts[1::2], parts[2::2], strict=True))


def test_workflow_is_opt_in_and_uses_no_secrets() -> None:
    text = WORKFLOW.read_text()
    opt_in = "vars.RECIPE_INSTALL_ENABLED == 'true' || github.event_name == 'workflow_dispatch'"
    jobs = workflow_jobs()
    assert jobs, "the workflow has no jobs"
    for name, job in jobs.items():
        assert re.search(rf"^    if: {re.escape(opt_in)}$", job, flags=re.MULTILINE), name
    for pattern in (r"secrets\s*[.\[]", r"\btoken\s*:", r"GITHUB_TOKEN", r"github\.token",
                    r"pull_request_target", r"ssh-key\s*:"):
        assert not re.search(pattern, text, flags=re.IGNORECASE), pattern


def test_workflow_reads_bootstrap_from_the_public_mirror_only() -> None:
    text = WORKFLOW.read_text()
    # Every checkout keeps no credential, and none of them checks out another repository.
    assert "repository:" not in text
    assert text.count("persist-credentials: false") == text.count("uses: actions/checkout@")
    fetches = re.findall(r"git -C _bootstrap fetch .*", text)
    url = f"https://github.com/{PUBLIC_BOOTSTRAP}.git"
    assert fetches == [f'git -C _bootstrap fetch -q --depth 1 {url} "$BOOTSTRAP_SHA"']


def test_workflow_installs_every_ready_recipe_on_each_host() -> None:
    job = workflow_jobs()["install"]
    block = job.split("      matrix:\n", 1)[1].split("\n    services:\n", 1)[0]
    listed = re.findall(r"^\s+- ([a-z0-9-]+@[a-z]+)$", block, flags=re.MULTILINE)
    assert sorted(listed) == matrix_entries()
    assert len(listed) == len(set(listed)), "a matrix entry is listed twice"


@pytest.mark.parametrize("name", COMPOSITIONS)
def test_composition_uses_current_recipe_patches(name: str) -> None:
    data = fixture(name)
    components = data["components"]
    assert len(components) >= 2
    assert set(components) <= set(READY)
    assert data["hosts"] == ["expo"]
    assert all(not fixture(member).get("prerequisites") for member in components)
    assert patches(name) == [FIXTURES / name / "host.patch"]
    runner().check_composition_inputs(data, name)


@pytest.mark.parametrize("name", COMPOSITIONS)
def test_composition_documents_all_the_shared_files(name: str) -> None:
    data = fixture(name)
    steps = (FIXTURES / name / "MANUAL_STEPS.md").read_text()
    files = set(patched_files(name))
    assert files >= {path for member in data["components"] for path in patched_files(member)}
    for path in files:
        assert f"`{path}`" in steps


def test_composition_refuses_changed_standalone_host_edits() -> None:
    data = fixture("customer-auth-stripe")
    data["components"]["customer-auth"] = "0" * 64
    run_install = runner()
    with pytest.raises(run_install.StepFailed, match=r"customer-auth host\.patch changed"):
        run_install.check_composition_inputs(data, "customer-auth-stripe")


def test_composition_refuses_overlapping_recipe_files(tmp_path: Path, monkeypatch) -> None:
    run_install = runner()
    monkeypatch.setattr(run_install, "CATALOG", tmp_path)
    data = fixture("customer-auth-stripe")
    for name in data["components"]:
        overlay = tmp_path / "recipes" / name / "overlay"
        overlay.mkdir(parents=True)
        (overlay / "settings.py").write_text("")
    with pytest.raises(run_install.StepFailed, match="both install settings.py"):
        run_install.check_composition_inputs(data, "customer-auth-stripe")


def test_a_recipe_labelled_ready_is_not_pending() -> None:
    listed = ready_in_readme()
    assert listed, "README.md has no recipes under '## Recipes'"
    assert not set(listed) & set(PENDING), "a ready recipe needs a full install fixture"


@pytest.mark.parametrize(
    ("entry", "valid"),
    [
        (
            {
                "reason": "Needs the universal Expo host",
                "blocker": "Bootstrap has no universal mode",
            },
            True,
        ),
        ({"reason": "Needs the universal Expo host"}, False),
        ({"reason": "Needs the universal Expo host", "blocker": "TBD"}, False),
        ({"reason": "Needs the universal Expo host", "blocker": "Bootstrap"}, False),
        ({"reason": "Needs the universal Expo host", "blocker": "TBD TBD TBD TBD"}, False),
        (
            {"reason": "todo, n/a, unknown.", "blocker": "Bootstrap has no universal mode"},
            False,
        ),
    ],
)
def test_pending_entry_rules(entry: dict, valid: bool) -> None:
    assert (not pending_problems(entry)) is valid


@pytest.mark.parametrize("recipe", PENDING)
def test_pending_recipe_names_its_blocker(recipe: str) -> None:
    folder = FIXTURES / recipe
    assert not (folder / "install.toml").exists(), f"{recipe}: pending and ready at once"
    entry = tomllib.loads((folder / "pending.toml").read_text())
    assert not pending_problems(entry), f"{recipe}: {pending_problems(entry)}"
    pytest.skip(f"{recipe}: install unverified. Blocker: {entry['blocker']}")


@pytest.mark.parametrize("recipe", READY)
def test_recipe_has_a_complete_fixture(recipe: str) -> None:
    for name in ("install.toml", "MANUAL_STEPS.md"):
        assert (FIXTURES / recipe / name).is_file(), f"{recipe}: {name} is missing"
    data = fixture(recipe)
    hosts = data.get("hosts")
    assert hosts == ["expo"], f"{recipe}: the pinned Bootstrap installs Expo apps"
    assert [p.name for p in patches(recipe)] == ["host.patch"], f"{recipe}: expected one host.patch"
    for prerequisite in data.get("prerequisites", []):
        assert prerequisite in READY, f"{recipe}: prerequisite {prerequisite} is not ready"
        # run_install.py installs direct prerequisites only.
        nested = fixture(prerequisite).get("prerequisites")
        assert not nested, f"{recipe}: prerequisite {prerequisite} has its own {nested}"
        missing = set(hosts) - set(fixture(prerequisite)["hosts"])
        assert not missing, f"{recipe}: prerequisite {prerequisite} does not install on {missing}"
    for copy in data.get("copies", []):
        assert (ROOT / "recipes" / recipe / copy["from"]).is_file()
    assert set(data.get("setup", [])) <= {"frontend", "mobile"}
    assert data.get("verify"), f"{recipe}: no guide checks"


@pytest.mark.parametrize("recipe", READY)
def test_changed_guide_commands_name_the_gap(recipe: str) -> None:
    for step in [*fixture(recipe).get("dependencies", []), *fixture(recipe).get("verify", [])]:
        assert step.get("cwd", "app") in {"app", "frontend", "client", "mobile", "catalog"}
        if step["run"] != step["guide"]:
            assert step.get("gap", "").strip(), f"{recipe}: {step['guide']!r} changed, no gap note"
    for step in fixture(recipe).get("not_run", []):
        assert step["guide"].strip() and step["reason"].strip()


@pytest.mark.parametrize("recipe", READY)
def test_guide_commands_match_the_current_guide(recipe: str) -> None:
    """Each recorded guide command is a whole line of RECIPE.md, or a whole inline code span."""
    text = (ROOT / "recipes" / recipe / "RECIPE.md").read_text()
    lines = {line.strip() for line in text.splitlines()}
    spans = set(re.findall(r"`([^`\n]+)`", text))
    for step in [*fixture(recipe).get("dependencies", []), *fixture(recipe).get("verify", [])]:
        guide = step["guide"]
        if "/path/to/" in guide:
            # The guide shows a placeholder path; the fixture substitutes it and names the gap.
            assert guide.replace("/path/to/", "") != guide and step.get("gap"), guide
            continue
        assert guide in lines or guide in spans, f"{recipe}: guide no longer says {guide!r}"


@pytest.mark.parametrize("recipe", READY)
def test_migrations_flag_matches_the_overlay(recipe: str) -> None:
    runner_module = runner()
    versions = ROOT / "recipes" / recipe / "overlay" / runner_module.VERSIONS
    ships = versions.is_dir() and any(versions.glob("*.py"))
    # A named copy (for example a profile's migration) also ships a revision.
    copies = fixture(recipe).get("copies", [])
    ships = ships or any(copy["to"].startswith(f"{runner_module.VERSIONS}/") for copy in copies)
    assert bool(fixture(recipe).get("migrations")) is ships, f"{recipe}: migrations must be {ships}"


@pytest.mark.parametrize("name", [*READY, *COMPOSITIONS])
def test_python_dependencies_go_through_uv(name: str) -> None:
    """A host.patch cannot hold a Python dependency edit.

    create-app writes uv.lock with the package versions of that day, so a uv.lock hunk
    would not apply later. A pyproject.toml hunk alone fails `uv sync --locked`. The guide's
    `uv add` command goes in `[[dependencies]]`, which updates both files.
    """
    edited = {"pyproject.toml", "uv.lock"} & set(patched_files(name))
    assert not edited, f"{name}: host.patch edits {sorted(edited)}; use [[dependencies]]"
    for step in fixture(name).get("dependencies", []):
        assert step["run"].startswith("uv "), f"{name}: {step['run']!r} is not a uv command"


def test_runner_installs_with_the_locked_uv_sync() -> None:
    source = (FIXTURES / "run_install.py").read_text()
    assert '"uv sync -q --locked --extra dev"' in source
    assert "pip install" not in source


@pytest.mark.parametrize("recipe", READY)
def test_host_patch_does_not_edit_the_recipe_overlay(recipe: str) -> None:
    overlay = ROOT / "recipes" / recipe / "overlay"
    for name in patched_files(recipe):
        assert not (overlay / name).is_file(), f"{recipe}: host.patch edits overlay file {name}"


@pytest.mark.parametrize("recipe", READY)
def test_every_host_edit_is_documented(recipe: str) -> None:
    steps = (FIXTURES / recipe / "MANUAL_STEPS.md").read_text()
    for name in patched_files(recipe):
        assert f"`{name}`" in steps, f"{recipe}: MANUAL_STEPS.md does not describe {name}"


@pytest.mark.parametrize("recipe", READY)
def test_host_patch_holds_no_local_paths_or_live_keys(recipe: str) -> None:
    for patch in patches(recipe):
        text = patch.read_text()
        assert not re.search(r"/(Users|home|root)/[A-Za-z]", text), patch.name
        live = r"\b(sk|rk)_live_|\bre_[A-Za-z0-9]{20,}|whsec_[A-Za-z0-9]{20,}"
        assert not re.search(live, text), patch.name


def runner():
    spec = importlib.util.spec_from_file_location("run_install", FIXTURES / "run_install.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_runner_reads_host_heads_in_both_revision_styles(tmp_path: Path) -> None:
    run_install = runner()
    (tmp_path / "001.py").write_text('revision: str = "001"\ndown_revision: str | None = None\n')
    (tmp_path / "002.py").write_text('revision: str = "002"\ndown_revision: str | None = "001"\n')
    assert run_install.script_heads(tmp_path) == ["002"]
    (tmp_path / "003.py").write_text('revision: str = "003"\ndown_revision: str | None = "002"\n')
    assert run_install.script_heads(tmp_path) == ["003"]


def test_runner_chains_only_the_first_recipe_revision_to_the_host_head(tmp_path: Path) -> None:
    run_install = runner()
    shipped = ROOT / "recipes" / "stripe-checkout" / "overlay" / run_install.VERSIONS
    versions = tmp_path / run_install.VERSIONS
    shutil.copytree(shipped, versions)
    before = {path.name: path.read_text() for path in versions.glob("*.py")}

    run_install.chain_to_host_head("stripe-checkout", tmp_path, "003")

    changed = [p.name for p in versions.glob("*.py") if p.read_text() != before[p.name]]
    assert changed == ["recipe_checkout.py"]
    assert 'down_revision = "003"' in (versions / "recipe_checkout.py").read_text()
    run_install.chain_to_host_head("stripe-checkout", tmp_path, "002")
    assert 'down_revision = "003"' in (versions / "recipe_checkout.py").read_text()


def test_runner_chains_a_copied_profile_migration_to_the_host_head(tmp_path: Path) -> None:
    run_install = runner()
    copies = [c for c in fixture("mobile-purchases")["copies"]
              if c["to"].startswith(f"{run_install.VERSIONS.as_posix()}/")]
    assert len(copies) == 1
    source = ROOT / "recipes" / "mobile-purchases" / copies[0]["from"]
    assert 'down_revision = "002"' in source.read_text()
    target = tmp_path / copies[0]["to"]
    target.parent.mkdir(parents=True)
    shutil.copy2(source, target)

    run_install.chain_to_host_head("mobile-purchases", tmp_path, "003", copies)

    assert 'down_revision = "003"' in target.read_text()


def test_runner_makes_relative_bootstrap_paths_absolute(tmp_path: Path, monkeypatch) -> None:
    # CI passes relative paths. subprocess would resolve them against the Bootstrap cwd.
    run_install = runner()
    seen = {}

    def fake_generate(args, pin, host, work, env):
        seen.update(bootstrap=args.bootstrap, cli=args.bootstrap_cli)
        raise run_install.StepFailed("stop after argument parsing")

    monkeypatch.setattr(run_install, "generate", fake_generate)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("sys.argv", [
        "run_install.py", "transactional-email@expo", "--bootstrap", "_bootstrap",
        "--bootstrap-cli", "_bootstrap/.venv/bin/agentic-app-bootstrap", "--work", "work",
    ])
    assert run_install.main() == 1
    assert seen["bootstrap"] == (tmp_path / "_bootstrap").resolve()
    assert seen["cli"] == tmp_path / "_bootstrap" / ".venv" / "bin" / "agentic-app-bootstrap"


def test_runner_reports_a_missing_program_as_a_failed_step(tmp_path: Path) -> None:
    run_install = runner()
    with pytest.raises(run_install.StepFailed, match="could not start"):
        run_install.run("Missing", [str(tmp_path / "no-such-program")], cwd=tmp_path, env={})


def test_runner_keeps_named_copies_inside_the_app(tmp_path: Path) -> None:
    run_install = runner()
    assert run_install.inside(tmp_path, "mobile/src/A.tsx", "copy") == tmp_path / "mobile/src/A.tsx"
    for escape in ("../outside.txt", "/etc/passwd", "mobile/../../outside.txt"):
        with pytest.raises(run_install.StepFailed, match="outside"):
            run_install.inside(tmp_path, escape, "copy")


def test_runner_quotes_app_paths_in_guide_checks(tmp_path: Path) -> None:
    run_install = runner()
    app = tmp_path / "app with space"
    app.mkdir()
    step = {"guide": "test -d /path/to/app", "run": "test -d {app}", "gap": "placeholder path"}
    run_install.checks("demo", {"verify": [step]}, app, {"PATH": "/usr/bin:/bin"})


def test_runner_refuses_a_database_that_is_not_empty(tmp_path: Path) -> None:
    run_install = runner()
    alembic = tmp_path / ".venv" / "bin" / "alembic"
    alembic.parent.mkdir(parents=True)
    alembic.write_text("#!/bin/sh\necho '002 (head)'\n")
    alembic.chmod(0o755)
    with pytest.raises(run_install.StepFailed, match="already has an Alembic version"):
        run_install.migrations(tmp_path, "demo", {"PATH": "/usr/bin:/bin"}, "postgresql://x/y")
