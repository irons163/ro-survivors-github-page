"""Build the Labyrinth Forest map (prt_maze03) from the unused Prontera forest field.

Baphomet's lair north of Prontera reuses the dense prontera_field woods (walkability,
heights, walls, 1500 trees, ponds and ambient sounds) and turns them into a cursed
night forest: greens sink toward dark teal, everything loses saturation and light,
a violet haze is mixed in, and the ponds turn to murky ink. Run it again after
changing the palette. It also repaints the Prontera Fields stage card at night as the
Labyrinth Forest card:

    python3 -m pip install pillow numpy
    python3 scripts/build-labyrinth-map.py
"""

import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02" / "assets"
SOURCE = ROOT / "maps" / "prontera_field"
NAME = "prt_maze03"
TARGET = ROOT / "maps" / NAME

COPY = ("walk.bin", "altitude.bin", "cells.bin", "heights.bin", "walls.bin",
        "models.bin", "shadow.png", "light.png", "ambient.json")

HAZE = np.array([0.34, 0.24, 0.52], np.float32)


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    d = mx - rgb.min(-1)
    safe = np.where(d == 0, 1, d)
    h = np.where(mx == r, ((g - b) / safe) % 6, 0)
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


def nightshade(image, hue=185.0, pull=0.55, sat=0.6, value=0.62, haze=0.18):
    """Pull greens toward dark teal, drain colour and light, and mix in violet haze."""
    rgba = np.asarray(image.convert("RGBA"), np.float32) / 255
    h, s, v = rgb_to_hsv(rgba[..., :3])
    weight = np.clip(1 - np.abs(h - 115) / 85, 0, 1) ** 0.6
    h = h + (hue - h) * weight * pull
    rgb = hsv_to_rgb(h, np.clip(s * sat, 0, 1), np.clip(v * value, 0, 1))
    rgb = rgb * (1 - haze) + HAZE * rgb.mean(-1, keepdims=True) * 1.6 * haze
    out = np.concatenate([np.clip(rgb, 0, 1), rgba[..., 3:]], -1) * 255
    return Image.fromarray(out.astype(np.uint8))


def main():
    if TARGET.exists():
        shutil.rmtree(TARGET)
    (TARGET / "models").mkdir(parents=True)
    (TARGET / "water").mkdir()
    for name in COPY:
        shutil.copy2(SOURCE / name, TARGET / name)

    nightshade(Image.open(SOURCE / "atlas.png")).save(TARGET / "atlas.png", optimize=True)
    nightshade(Image.open(SOURCE / "minimap.png")).convert("RGB").save(
        TARGET / "minimap.png", optimize=True)

    models = json.loads((SOURCE / "models.json").read_text())
    for texture in models["textures"]:
        nightshade(Image.open(SOURCE / texture), value=0.7).save(TARGET / texture, optimize=True)
    # Cold moonlight with a violet ambient fill.
    models["light"] = {**models["light"], "diffuse": [0.56, 0.58, 0.78], "ambient": [0.26, 0.2, 0.36]}
    if models.get("water"):
        models["water"] = {**models["water"], "waveHeight": 0.12, "waveSpeed": 1.2, "animSpeed": 1.2}
    (TARGET / "models.json").write_text(json.dumps(models, ensure_ascii=False, separators=(",", ":")))
    for frame in sorted((SOURCE / "water").glob("w*.jpg")):
        nightshade(Image.open(frame), hue=270, pull=1, sat=0.5, value=0.45, haze=0.4).convert("RGB").save(
            TARGET / "water" / frame.name, quality=88)

    # Stage-select card: the Prontera fields illustration at night, walls in the distance.
    nightshade(Image.open(ROOT / "stages" / "prontera.jpg"), sat=0.5, value=0.5, haze=0.35).convert("RGB").save(
        ROOT / "stages" / "labyrinth.jpg", quality=88)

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
