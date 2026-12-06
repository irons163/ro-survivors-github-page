"""Build the Morroc Pyramid map from the Prontera sewer layout.

The pyramid reuses the sewer's symmetric, torch-lit corridor geometry (walkability,
heights, walls, models and fire positions) and repaints every texture as sandstone:
the floor/wall atlas, the prop textures, the minimap and the water frames (which
become dark quicksand). Run it again after changing the palette:

    python3 -m pip install pillow numpy
    python3 scripts/build-pyramid-map.py
"""

import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02" / "assets"
SOURCE = ROOT / "maps" / "prt_sewer"
TARGET = ROOT / "maps" / "pyramid"

# Luminance -> sandstone colour ramp (dark umber shadows to pale sun-bleached stone).
SANDSTONE = [(0.00, (28, 16, 8)), (0.25, (92, 58, 28)), (0.50, (168, 122, 66)),
             (0.75, (214, 172, 104)), (1.00, (246, 222, 166))]
QUICKSAND = [(0.00, (20, 12, 4)), (0.40, (74, 48, 18)), (0.75, (128, 90, 40)),
             (1.00, (186, 146, 82))]
COPY = ("walk.bin", "altitude.bin", "cells.bin", "heights.bin", "walls.bin",
        "models.bin", "shadow.png", "light.png")


def ramp(lum, stops):
    xs = np.array([s[0] for s in stops])
    out = np.empty(lum.shape + (3,), np.float32)
    for c in range(3):
        out[..., c] = np.interp(lum, xs, [s[1][c] for s in stops])
    return out


def recolor(image, stops, contrast=1.15, lift=0.0):
    rgba = np.asarray(image.convert("RGBA"), np.float32) / 255
    lum = rgba[..., 0] * .299 + rgba[..., 1] * .587 + rgba[..., 2] * .114
    lum = np.clip((lum - .5) * contrast + .5 + lift, 0, 1)
    rgb = ramp(lum, stops)
    out = np.concatenate([rgb, rgba[..., 3:] * 255], axis=-1)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def main():
    if TARGET.exists():
        shutil.rmtree(TARGET)
    (TARGET / "models").mkdir(parents=True)
    (TARGET / "water").mkdir()
    for name in COPY:
        shutil.copy2(SOURCE / name, TARGET / name)

    recolor(Image.open(SOURCE / "atlas.png"), SANDSTONE, 1.2, .04).save(TARGET / "atlas.png", optimize=True)
    recolor(Image.open(SOURCE / "minimap.png"), SANDSTONE, 1.1, .02).convert("RGB").save(TARGET / "minimap.png", optimize=True)

    models = json.loads((SOURCE / "models.json").read_text())
    for texture in models["textures"]:
        recolor(Image.open(SOURCE / texture), SANDSTONE, 1.05).save(TARGET / texture, optimize=True)
    # Warm the scene light so props match the torch-lit sandstone.
    models["light"] = {**models["light"], "diffuse": [0.62, 0.52, 0.4], "ambient": [0.56, 0.46, 0.34]}
    # Quicksand moves slower than sewer water.
    models["water"] = {**models["water"], "waveHeight": 0.08, "waveSpeed": 1.5, "animSpeed": 1.5}
    (TARGET / "models.json").write_text(json.dumps(models, ensure_ascii=False, separators=(",", ":")))
    for frame in sorted((SOURCE / "water").glob("w*.jpg")):
        recolor(Image.open(frame), QUICKSAND, 1.3).convert("RGB").save(TARGET / "water" / frame.name, quality=88)

    meta = json.loads((SOURCE / "map.json").read_text())
    meta["name"] = "pyramid"
    meta["ambient"] = None
    (TARGET / "map.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2))

    manifest_path = ROOT / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    if manifest["maps"].get("pyramid") != "maps/pyramid/map.json":
        manifest["maps"]["pyramid"] = "maps/pyramid/map.json"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    print(f"Built {TARGET.relative_to(ROOT.parent)}")


if __name__ == "__main__":
    main()
