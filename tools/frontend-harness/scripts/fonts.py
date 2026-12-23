# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.60.1"]
# ///
"""Build self-hosted OFL font files for a theme from the Google Fonts repository.

Native gets one static TTF per weight (iOS reads the weight from the file).
The web gets one WOFF2 file per family. A variable source stays variable on the web.
Both are subset to Latin and Latin Extended. The family's OFL.txt is copied next to them.

A family with one file per weight (no variable source) gets one TTF and one WOFF2 per weight.
Name its file with {style}; the script fills in Regular, Medium, SemiBold, and so on.

Usage:
  uv run scripts/fonts.py --repo-dir jetbrainsmono --file "JetBrainsMono[wght].ttf" \
      --slug jetbrains-mono --weights 400,600 --out <theme>/fonts
  uv run scripts/fonts.py --repo-dir barlow --file "Barlow-{style}.ttf" \
      --slug barlow --weights 400,600 --out <theme>/fonts
"""

from __future__ import annotations

import argparse
import io
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

RAW = "https://raw.githubusercontent.com/google/fonts/main/ofl"
CACHE = Path.home() / ".cache" / "frontend-harness-fonts"
UNICODES = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,"
    "U+2000-206F,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+2713,U+FEFF,U+FFFD,"
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,"
    "U+20A0-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"
)


def fetch(repo_dir: str, name: str) -> bytes:
    cached = CACHE / repo_dir / name
    if not cached.exists():
        cached.parent.mkdir(parents=True, exist_ok=True)
        url = f"{RAW}/{repo_dir}/{urllib.parse.quote(name)}"
        with urllib.request.urlopen(url, timeout=60) as response:  # noqa: S310 - fixed https host
            cached.write_bytes(response.read())
    return cached.read_bytes()


def subset_font(font: TTFont, flavor: str | None) -> bytes:
    # Round-trip first: the subsetter can fail on a lazily loaded instanced font.
    buffer = io.BytesIO()
    font.save(buffer)
    font = TTFont(io.BytesIO(buffer.getvalue()))
    options = subset.Options()
    options.flavor = flavor
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    sub = subset.Subsetter(options)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(font)
    out = io.BytesIO()
    font.flavor = flavor
    font.save(out)
    return out.getvalue()


def pin_other_axes(font: TTFont) -> dict[str, float]:
    if "fvar" not in font:
        return {}
    return {a.axisTag: a.defaultValue for a in font["fvar"].axes if a.axisTag != "wght"}


WEIGHT_NAMES = {
    100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium",
    600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black",
}


def name_static(font: TTFont, weight: int, italic: bool) -> None:
    """Give each static instance unique names, so iOS can register every weight."""
    names = font["name"]
    family = names.getDebugName(16) or names.getDebugName(1)
    style = WEIGHT_NAMES[weight] + (" Italic" if italic else "")
    if style == "Regular Italic":
        style = "Italic"
    ribbi = style in ("Regular", "Italic", "Bold", "Bold Italic")
    legacy_family = family if ribbi else f"{family} {WEIGHT_NAMES[weight]}"
    legacy_style = style if ribbi else ("Italic" if italic else "Regular")
    postscript = f"{family.replace(' ', '')}-{style.replace(' ', '')}"
    for name_id, value in (
        (1, legacy_family),
        (2, legacy_style),
        (4, f"{family} {style}"),
        (6, postscript),
        (16, family),
        (17, style),
    ):
        names.setName(value, name_id, 3, 1, 0x409)
        names.setName(value, name_id, 1, 0, 0)
    names.removeNames(nameID=25)


def build_static(
    repo_dir: str, template: str, slug: str, weights: list[int], out: Path
) -> list[str]:
    """A family that ships one file per weight: one TTF and one WOFF2 per weight."""
    out.mkdir(parents=True, exist_ok=True)
    written = []
    for weight in weights:
        source = fetch(repo_dir, template.replace("{style}", WEIGHT_NAMES[weight]))
        for flavor, ext in ((None, "ttf"), ("woff2", "woff2")):
            font = TTFont(io.BytesIO(source))
            name_static(font, weight, False)
            name = f"{slug}-{weight}.{ext}"
            (out / name).write_bytes(subset_font(font, flavor))
            written.append(name)
    license_name = f"{slug}-OFL.txt"
    (out / license_name).write_bytes(fetch(repo_dir, "OFL.txt"))
    written.append(license_name)
    return written


def build(repo_dir: str, file: str, slug: str, weights: list[int], out: Path, italic: bool = False) -> list[str]:
    if "{style}" in file:
        return build_static(repo_dir, file, slug, weights, out)
    out.mkdir(parents=True, exist_ok=True)
    source = fetch(repo_dir, file)
    written = []
    variable = "fvar" in TTFont(io.BytesIO(source))
    suffix = "-italic" if italic else ""

    for weight in weights:
        font = TTFont(io.BytesIO(source))
        if variable:
            axes = pin_other_axes(font)
            axes["wght"] = weight
            font = instancer.instantiateVariableFont(font, axes)
        font["OS/2"].usWeightClass = weight
        name_static(font, weight, italic)
        name = f"{slug}-{weight}{suffix}.ttf"
        (out / name).write_bytes(subset_font(font, None))
        written.append(name)

    web = TTFont(io.BytesIO(source))
    if variable:
        axes = pin_other_axes(web)
        axes["wght"] = (min(weights), max(weights)) if len(weights) > 1 else weights[0]
        web = instancer.instantiateVariableFont(web, axes)
    name = f"{slug}{suffix}.woff2"
    (out / name).write_bytes(subset_font(web, "woff2"))
    written.append(name)

    license_name = f"{slug}-OFL.txt"
    (out / license_name).write_bytes(fetch(repo_dir, "OFL.txt"))
    written.append(license_name)
    return written


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-dir", required=True, help="folder under ofl/ in google/fonts")
    parser.add_argument(
        "--file",
        required=True,
        help="font file name in that folder; for one file per weight, use {style}: Barlow-{style}.ttf",
    )
    parser.add_argument("--slug", required=True)
    parser.add_argument("--weights", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--italic", action="store_true")
    args = parser.parse_args()
    weights = [int(w) for w in args.weights.split(",")]
    for name in build(args.repo_dir, args.file, args.slug, weights, Path(args.out), args.italic):
        print(name)


if __name__ == "__main__":
    main()
