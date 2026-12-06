"""Build the Orc Village map (gef_fild10) from the unused Geffen forest camp layout.

The village reuses the goblin_camp field geometry (walkability, heights, walls, trees,
bushes and ambient sounds) and turns the green forest into the scorched, rust-coloured
orc lands west of Geffen: greens shift toward dry ochre, the ground darkens and the
scene light turns to a dusty late-afternoon orange. Run it again after changing the
palette. It also repaints the Goblin Camp stage card as the Orc Village card:

    python3 -m pip install pillow numpy
    python3 scripts/build-orc-village-map.py
"""

import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02" / "assets"
SOURCE = ROOT / "maps" / "goblin_camp"
NAME = "gef_fild10"
TARGET = ROOT / "maps" / NAME

COPY = ("walk.bin", "altitude.bin", "cells.bin", "heights.bin", "walls.bin",
        "models.bin", "shadow.png", "light.png", "ambient.json")

# Hue (degrees) that greens are pulled toward, and how far they move.
DRY_HUE = 28.0
DRY_PULL = 0.85


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    safe = np.where(d == 0, 1, d)
    h = np.where(mx == r, ((g - b) / safe) % 6, h)
    h = np.where(mx == g, (b - r) / safe + 2, h)
    h = np.where(mx == b, (r - g) / safe + 4, h)
    h = np.where(d == 0, 0, h) * 60
    s = np.where(mx == 0, 0, d / np.where(mx == 0, 1, mx))
    return h, s, mx


def hsv_to_rgb(h, s, v):
    c = v * s
    hp = (h % 360) / 60
    x = c * (1 - np.abs(hp % 2 - 1))
    z = np.zeros_like(h)
    sector = np.floor(hp).astype(int) % 6
    r = np.choose(sector, [c, x, z, z, x, c])
    g = np.choose(sector, [x, c, c, x, z, z])
    b = np.choose(sector, [z, z, x, c, c, x])
    m = v - c
    return np.stack([r + m, g + m, b + m], -1)


def scorch(image, pull=DRY_PULL, sat=0.85, value=0.9, warm=0.04):
    """Pull greens toward dry ochre, keep other hues, and darken slightly."""
    rgba = np.asarray(image.convert("RGBA"), np.float32) / 255
    h, s, v = rgb_to_hsv(rgba[..., :3])
    # Weight is 1 across yellow-green..cyan and fades out toward red and blue.
    weight = np.clip(1 - np.abs(h - 115) / 85, 0, 1) ** 0.6
    h = h + (DRY_HUE - h) * weight * pull
    s = np.clip(s * sat, 0, 1)
    v = np.clip(v * value, 0, 1)
    rgb = hsv_to_rgb(h, s, v)
    rgb[..., 0] += warm
    rgb[..., 2] -= warm * 0.5
    out = np.concatenate([np.clip(rgb, 0, 1), rgba[..., 3:]], -1) * 255
    return Image.fromarray(out.astype(np.uint8))


def main():
    if TARGET.exists():
        shutil.rmtree(TARGET)
    (TARGET / "models").mkdir(parents=True)
    for name in COPY:
        shutil.copy2(SOURCE / name, TARGET / name)

    scorch(Image.open(SOURCE / "atlas.png"), value=0.86).save(TARGET / "atlas.png", optimize=True)
    scorch(Image.open(SOURCE / "minimap.png"), value=0.86).convert("RGB").save(TARGET / "minimap.png", optimize=True)

    models = json.loads((SOURCE / "models.json").read_text())
    for texture in models["textures"]:
        scorch(Image.open(SOURCE / texture), pull=0.9, sat=0.9).save(TARGET / texture, optimize=True)
    # Dusty orange late-afternoon light over the orc lands.
    models["light"] = {**models["light"], "diffuse": [0.92, 0.72, 0.52], "ambient": [0.3, 0.24, 0.2]}
    (TARGET / "models.json").write_text(json.dumps(models, ensure_ascii=False, separators=(",", ":")))

    # Stage-select card: the goblin camp illustration in the same scorched palette.
    scorch(Image.open(ROOT / "stages" / "goblin_camp.jpg"), value=0.92).convert("RGB").save(
        ROOT / "stages" / "orc_village.jpg", quality=88)

    meta = json.loads((SOURCE / "map.json").read_text())
    meta["name"] = NAME
    (TARGET / "map.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2))

    manifest_path = ROOT / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    if manifest["maps"].get(NAME) != f"maps/{NAME}/map.json":
        manifest["maps"][NAME] = f"maps/{NAME}/map.json"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    print(f"Built {TARGET.relative_to(ROOT.parent)}")


if __name__ == "__main__":
    main()
