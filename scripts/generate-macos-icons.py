#!/usr/bin/env python3
"""Rasterize Picto artwork and apply Apple's macOS squircle mask."""

from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / "src-tauri" / "icons"
ICON_PACKAGE = ICONS / "Picto.icon"
ASSETS = ICON_PACKAGE / "Assets"
SSAA = 4


def rasterize_svg(svg: Path, size: int, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        subprocess.run(
            ["qlmanage", "-t", "-s", str(size), "-o", str(tmp_path), str(svg)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        produced = tmp_path / f"{svg.name}.png"
        image = Image.open(produced).convert("RGBA")
        if image.size != (size, size):
            image = image.resize((size, size), Image.Resampling.LANCZOS)
        image.save(dest)


def squircle_polygon(size: int) -> list[tuple[float, float]]:
    """Apple squircle as a superellipse (|x|^5 + |y|^5 = 1), edge-to-edge."""
    n = 5.0
    samples = 720
    half = size / 2.0
    points: list[tuple[float, float]] = []
    for i in range(samples):
        theta = (2 * math.pi * i) / samples
        cos_t = math.cos(theta)
        sin_t = math.sin(theta)
        x = half * (abs(cos_t) ** (2 / n)) * (1 if cos_t >= 0 else -1)
        y = half * (abs(sin_t) ** (2 / n)) * (1 if sin_t >= 0 else -1)
        points.append((half + x, half + y))
    return points


def make_squircle_mask(size: int) -> Image.Image:
    big = size * SSAA
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    draw.polygon(squircle_polygon(big), fill=255)
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def apply_mask(image: Image.Image) -> Image.Image:
    image = image.convert("RGBA")
    mask = make_squircle_mask(image.size[0])
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    out.paste(image, (0, 0))
    out.putalpha(mask)
    return out


def write_icon_json() -> None:
    ICON_PACKAGE.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    (ICON_PACKAGE / "icon.json").write_text(
        """{
  "groups": [
    {
      "layers": [
        {
          "glass": false,
          "hidden": false,
          "image-name": "icon.png",
          "name": "Icon",
          "opacity": 1
        }
      ],
      "lighting": "combined",
      "name": "Picto",
      "shadow": {
        "kind": "none",
        "opacity": 0
      },
      "specular": false,
      "translucency": {
        "enabled": false,
        "value": 0.5
      }
    }
  ],
  "supported-platforms": {
    "squares": ["macOS"]
  }
}
""",
        encoding="utf-8",
    )


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    full_png = ICONS / "icon-full-1024.png"
    squircle_png = ICONS / "icon-macos-1024.png"

    rasterize_svg(ROOT / "app-icon.svg", 1024, full_png)
    apply_mask(Image.open(full_png)).save(squircle_png)

    write_icon_json()
    shutil.copy2(full_png, ASSETS / "icon.png")

    print(f"wrote {squircle_png}")
    print(f"wrote {ICON_PACKAGE}")


if __name__ == "__main__":
    main()
