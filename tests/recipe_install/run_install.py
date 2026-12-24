"""Install recipes into a freshly generated Bootstrap app and run their checks.

The fixture for each recipe is in ``tests/recipe_install/<recipe>/``:

- ``install.toml``: the host frontends, prerequisites, named copies, setup, the guide's
  dependency commands (``[[dependencies]]``), and the checks.
- ``host.patch``: the hand edits that the guide asks for in host-owned files.
- ``MANUAL_STEPS.md``: each hand edit, the guide text that asks for it, and the gaps.

The pinned Bootstrap creates Expo apps. Pass ``RECIPE`` or ``RECIPE@expo``.

The runner does not activate the app's virtual environment. A guide command that
needs a change to run is recorded in ``install.toml`` with its ``gap`` note, so CI
shows the gap instead of hiding it.

Usage:

    python tests/recipe_install/run_install.py RECIPE[@HOST] \
        --bootstrap /path/to/agentic-app-bootstrap \
        --bootstrap-cli /path/to/agentic-app-bootstrap/.venv/bin/agentic-app-bootstrap \
        --work /tmp/recipe-install \
        [--database-url postgresql://postgres:postgres@127.0.0.1:5432/recipe_install]
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tempfile
import tomllib
from pathlib import Path

HERE = Path(__file__).resolve().parent
CATALOG = HERE.parents[1]
ALEMBIC = ".venv/bin/alembic -c app/db/migrations/alembic.ini"
VERSIONS = Path("app/db/migrations/versions")
HOSTS = ("expo",)
# The recipe migrations chain to this Bootstrap revision as shipped.
SHIPPED_BASE = "002"
REVISION = re.compile(r"""^revision(?:\s*:[^=\n]+)?\s*=\s*["']([^"']+)["']""", re.MULTILINE)
DOWN_REVISION = re.compile(
    r"""^(down_revision(?:\s*:[^=\n]+)?\s*=\s*)["']([^"']*)["']""", re.MULTILINE
)


class StepFailed(RuntimeError):
    pass


def hosts_of(recipe: str, fixture: dict) -> list[str]:
    hosts = fixture.get("hosts")
    if not hosts or not set(hosts) <= set(HOSTS):
        raise SystemExit(f"{recipe}: install.toml must set hosts to a list from {HOSTS}.")
    return hosts


def load(recipe: str) -> dict:
    path = HERE / recipe / "install.toml"
    pending = HERE / recipe / "pending.toml"
    if pending.is_file():
        entry = tomllib.loads(pending.read_text())
        raise SystemExit(f"SKIP {recipe}: install unverified. Blocker: {entry.get('blocker')}")
    if not path.is_file():
        raise SystemExit(f"No install fixture for recipe {recipe!r}: {path} is missing.")
    return tomllib.loads(path.read_text())


def run(label: str, command: str | list[str], *, cwd: Path, env: dict[str, str]) -> None:
    """Run one step. Print the command, and the output tail on failure."""
    shown = command if isinstance(command, str) else " ".join(command)
    print(f"::group::{label}: {shown}", flush=True)
    args = ["bash", "-c", command] if isinstance(command, str) else command
    try:
        result = subprocess.run(args, cwd=cwd, env=env, capture_output=True, text=True)
    except OSError as error:
        print("::endgroup::", flush=True)
        raise StepFailed(f"{label} could not start: {error}") from error
    print(result.stdout[-6000:], flush=True)
    if result.returncode:
        print(result.stderr[-6000:], flush=True)
    print("::endgroup::", flush=True)
    if result.returncode:
        raise StepFailed(f"{label} failed (exit {result.returncode}): {shown}")


def base_env() -> dict[str, str]:
    """Return a synthetic environment with no provider keys and no active venv."""
    keep = ("PATH", "HOME", "LANG", "TMPDIR", "CI", "DOCKER_HOST", "XDG_CACHE_HOME", "UV_CACHE_DIR")
    env = {name: os.environ[name] for name in keep if name in os.environ}
    path = [part for part in env.get("PATH", "").split(os.pathsep) if "/.venv/" not in part + "/"]
    env["PATH"] = os.pathsep.join(path)
    env["SESSION_SECRET"] = secrets.token_urlsafe(48)
    # Every uv command in the app (guide steps and the install) uses the same Python.
    env["UV_PYTHON"] = "3.12"
    # Keep the catalog checkout clean when its check scripts run.
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return env


def generate(
    args: argparse.Namespace, pin: dict, host: str, work: Path, env: dict[str, str]
) -> Path:
    head = subprocess.run(
        ["git", "-C", str(args.bootstrap), "rev-parse", "HEAD"],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    if head != pin["sha"]:
        raise StepFailed(f"Bootstrap checkout is at {head}; the fixtures need {pin['sha']}.")
    # Each run owns a new folder under --work. The runner never deletes existing files.
    work.mkdir(parents=True, exist_ok=True)
    run_dir = Path(tempfile.mkdtemp(prefix=f"{args.recipe}-{host}-", dir=work))
    print(f"Run folder: {run_dir}", flush=True)
    app = run_dir / pin["slug"]
    run(
        f"Generate the app ({host} frontend)",
        [
            str(args.bootstrap_cli), "create-app", pin["slug"], "--description", pin["description"],
            "--no-github", "--no-deploy", "--output-dir", str(run_dir),
        ],
        cwd=args.bootstrap, env=env,
    )
    git_env = {**env, "GIT_AUTHOR_NAME": "recipe-ci", "GIT_AUTHOR_EMAIL": "recipe-ci@example.test",
               "GIT_COMMITTER_NAME": "recipe-ci", "GIT_COMMITTER_EMAIL": "recipe-ci@example.test"}
    run("Record the generated app", "git init -q && git add -A && git commit -q -m generated",
        cwd=app, env=git_env)
    return app


def script_heads(versions: Path) -> list[str]:
    """Return the heads of the migration scripts in ``versions``, read from their source."""
    revisions, parents = set(), set()
    for path in versions.glob("*.py"):
        text = path.read_text()
        revision = REVISION.search(text)
        if not revision:
            continue
        revisions.add(revision.group(1))
        down = DOWN_REVISION.search(text)
        if down and down.group(2):
            parents.add(down.group(2))
    return sorted(revisions - parents)


def chain_to_host_head(
    recipe: str, app: Path, host_head: str, copies: list[dict] | None = None
) -> None:
    """Apply the guide's migration rule after the overlay copy and the named copies.

    When the host head is not the shipped base, change only the ``down_revision`` of the
    recipe's first revision (the one that names the shipped base). Later revisions stay
    chained as shipped. A named copy into the versions folder (a profile's migration)
    counts as a shipped revision.
    """
    source = CATALOG / "recipes" / recipe
    shipped = source / "overlay" / VERSIONS
    # Installed path (relative to the app) -> shipped file.
    revisions = {
        (VERSIONS / path.name).as_posix(): path
        for path in (sorted(shipped.glob("*.py")) if shipped.is_dir() else [])
    }
    for copy in copies or []:
        if copy["to"].startswith(f"{VERSIONS.as_posix()}/") and copy["to"].endswith(".py"):
            revisions[copy["to"]] = source / copy["from"]
    if host_head == SHIPPED_BASE or not revisions:
        return
    first = []
    for installed, path in sorted(revisions.items()):
        down = DOWN_REVISION.search(path.read_text())
        if down and down.group(2) == SHIPPED_BASE:
            first.append(installed)
    if not first:
        return
    if len(first) != 1:
        raise StepFailed(f"{recipe}: more than one revision chains to {SHIPPED_BASE}: {first}")
    target = app / first[0]
    text = target.read_text()
    target.write_text(
        DOWN_REVISION.sub(lambda match: f'{match.group(1)}"{host_head}"', text, count=1)
    )
    print(
        f"Chain {recipe} revision {Path(first[0]).name} to the host head {host_head}"
        f" (was {SHIPPED_BASE}; the guide's migration rule).",
        flush=True,
    )


def inside(root: Path, relative: str, label: str) -> Path:
    """Return ``root / relative``, or stop when the path leaves ``root``."""
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise StepFailed(f"{label} {relative!r} is outside {root}.")
    return path


def install_overlay(recipe: str, app: Path) -> None:
    """Copy the overlay and named files, then chain the first recipe migration."""
    fixture = load(recipe)
    source = CATALOG / "recipes" / recipe
    heads = script_heads(app / VERSIONS) if (app / VERSIONS).is_dir() else []
    shutil.copytree(source / "overlay", app, dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("__pycache__"))
    for copy in fixture.get("copies", []):
        origin = inside(source, copy["from"], f"{recipe} copy source")
        target = inside(app, copy["to"], f"{recipe} copy target")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(origin, target)
    if fixture.get("migrations"):
        chain_to_host_head(recipe, app, single_head("The host before " + recipe, heads),
                           fixture.get("copies", []))


def apply_host_patch(recipe: str, app: Path, env: dict[str, str]) -> None:
    patch = HERE / recipe / "host.patch"
    if patch.stat().st_size:
        run(f"Apply the {recipe} host edits", ["git", "apply", "--whitespace=nowarn", str(patch)],
            cwd=app, env=env)


def check_composition_inputs(fixture: dict, name: str) -> None:
    """Require a fresh review when a member's standalone host edits change."""
    owned: dict[str, str] = {}
    for recipe, expected in fixture["components"].items():
        patch = HERE / recipe / "host.patch"
        if hashlib.sha256(patch.read_bytes()).hexdigest() != expected:
            raise StepFailed(
                f"{name}: {recipe} host.patch changed. "
                "Reconcile and re-record the combined host patch before updating its digest."
            )
        overlay = CATALOG / "recipes" / recipe / "overlay"
        paths = {path.relative_to(overlay).as_posix() for path in overlay.rglob("*")
                 if path.is_file() and "__pycache__" not in path.parts}
        paths.update(copy["to"] for copy in load(recipe).get("copies", []))
        for path in sorted(paths):
            if path in owned:
                raise StepFailed(f"{name}: {owned[path]} and {recipe} both install {path}.")
            owned[path] = recipe


def dependencies(recipe: str, fixture: dict, app: Path, env: dict[str, str]) -> None:
    """Run the guide's dependency commands, for example ``uv add``, before the install."""
    for step in fixture.get("dependencies", []):
        label = f"{recipe} dependency step"
        if step["run"] != step["guide"]:
            label += " (changed from the guide: see gap note)"
        run(label, step["run"], cwd=app, env=env)


def setup(app: Path, setups: set[str], env: dict[str, str]) -> None:
    # The app's CI and Dockerfile install with `uv sync --locked`. It stops when uv.lock
    # does not match pyproject.toml, so a recipe that changes a Python dependency
    # without updating uv.lock fails here, as its deploy would.
    run("Install the app", "uv sync -q --locked --extra dev", cwd=app, env=env)
    if "frontend" in setups:
        run("Install the web app", "pnpm install --no-frozen-lockfile", cwd=app, env=env)
    if "mobile" in setups:
        run("Install the mobile app", "npm ci", cwd=app / "mobile", env=env)


def alembic_heads(app: Path, tree: Path, env: dict[str, str]) -> list[str]:
    """Return the Alembic heads of the migration scripts in ``tree``, with the app's venv."""
    result = subprocess.run(
        [str(app / ".venv" / "bin" / "alembic"), "-c", "app/db/migrations/alembic.ini", "heads"],
        cwd=tree, env=env, capture_output=True, text=True,
    )
    if result.returncode:
        raise StepFailed(f"alembic heads failed in {tree}: {result.stderr[-2000:]}")
    return re.findall(r"^(\S+) \(head\)", result.stdout, flags=re.MULTILINE)


def single_head(label: str, heads: list[str]) -> str:
    if len(heads) != 1:
        raise StepFailed(f"{label} must have one Alembic head; found {heads or 'none'}.")
    return heads[0]


def migrations(app: Path, slug: str, env: dict[str, str], database_url: str | None) -> None:
    """Upgrade, compare models to the schema, downgrade to the host head, and upgrade again."""
    if not database_url:
        raise StepFailed("This recipe ships migrations. Pass --database-url (disposable Postgres).")
    db_env = {**env, "DATABASE_URL": database_url}
    migrate = f".venv/bin/{slug}-migrate"
    # The downgrade step drops recipe tables, so accept only a new, empty database.
    current = subprocess.run(
        [str(app / ".venv" / "bin" / "alembic"), "-c", "app/db/migrations/alembic.ini", "current"],
        cwd=app, env=db_env, capture_output=True, text=True,
    )
    if current.returncode:
        raise StepFailed(f"alembic current failed: {current.stderr[-2000:]}")
    if current.stdout.strip():
        raise StepFailed("The database already has an Alembic version. Pass a new, empty database.")
    # The generated commit holds the host before the install. Read its head from a checkout.
    before = Path(tempfile.mkdtemp(prefix="host-before-", dir=app.parent))
    run("Check out the host before the install",
        ["git", "-C", str(app), "worktree", "add", "-q", "--detach", str(before), "HEAD"],
        cwd=app, env=env)
    host_head = single_head("The generated host", alembic_heads(app, before, env))
    installed_head = single_head("The installed app", alembic_heads(app, app, env))
    print(f"Host head {host_head}; installed head {installed_head}.", flush=True)
    run("Migrate", migrate, cwd=app, env=db_env)
    run("Alembic check", f"{ALEMBIC} check", cwd=app, env=db_env)
    run("Downgrade to the host head", f"{ALEMBIC} downgrade {host_head}", cwd=app, env=db_env)
    run("Migrate again", migrate, cwd=app, env=db_env)


def checks(recipe: str, fixture: dict, app: Path, env: dict[str, str]) -> None:
    places = {
        "app": app, "frontend": app / "frontend", "client": app / "client",
        "mobile": app / "mobile", "catalog": CATALOG,
    }
    for step in fixture.get("verify", []):
        command = (step["run"].replace("{app}", shlex.quote(str(app)))
                   .replace("{catalog}", shlex.quote(str(CATALOG))))
        label = f"{recipe} guide check"
        if step["run"] != step["guide"]:
            label += " (changed from the guide: see gap note)"
        run(label, command, cwd=places[step.get("cwd", "app")], env=env)


def host_checks(app: Path, setups: set[str], env: dict[str, str]) -> None:
    run("Host test suite", ".venv/bin/python -m pytest -q -p no:cacheprovider", cwd=app, env=env)
    run("Host lint", ".venv/bin/ruff check .", cwd=app, env=env)
    if "frontend" in setups:
        frontend = app / "frontend"
        run("Web type check", "npx tsc --noEmit", cwd=frontend, env=env)
        run("Web tests", "pnpm test", cwd=frontend, env=env)
        run("Web build", "pnpm run build", cwd=frontend, env=env)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("recipe")
    parser.add_argument("--bootstrap", type=Path, required=True)
    parser.add_argument("--bootstrap-cli", type=Path, required=True)
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--database-url")
    args = parser.parse_args()
    # subprocess resolves a relative program against its cwd, not the caller's folder.
    args.bootstrap = args.bootstrap.resolve()
    args.bootstrap_cli = args.bootstrap_cli.absolute()

    pin = tomllib.loads((HERE / "bootstrap.toml").read_text())
    args.recipe, _, host = args.recipe.partition("@")
    fixture = load(args.recipe)
    host = host or hosts_of(args.recipe, fixture)[0]
    composed = "components" in fixture
    order = (
        list(fixture["components"])
        if composed
        else [*fixture.get("prerequisites", []), args.recipe]
    )
    setups = set()
    for name in order:
        if host not in hosts_of(name, load(name)):
            raise SystemExit(f"{name} does not install on a {host} host ({args.recipe}@{host}).")
        setups |= set(load(name).get("setup", []))
    env = base_env()
    try:
        if composed:
            check_composition_inputs(fixture, args.recipe)
        app = generate(args, pin, host, args.work.resolve(), env)
        for name in order:
            install_overlay(name, app)
            if not composed:
                apply_host_patch(name, app, env)
        if composed:
            apply_host_patch(args.recipe, app, env)
        for name in order:
            dependencies(name, load(name), app, env)
        setup(app, setups, env)
        checks_for = [args.recipe] if composed else order
        for name in checks_for:
            checks(name, load(name), app, env)
        host_checks(app, setups, env)
        if any(load(name).get("migrations") for name in order):
            migrations(app, pin["slug"], env, args.database_url)
    except StepFailed as error:
        print(f"FAIL {args.recipe}@{host}: {error}", flush=True)
        return 1
    print(f"PASS {args.recipe}@{host} ({' + '.join(order)})", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
