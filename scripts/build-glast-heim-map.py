"""Build the Glast Heim map (glast_01) from the Prontera castle district.

Glast Heim was once a city as grand as Prontera, so the ruined castle reuses the
prt_throne layout (walkability, heights, walls, houses, trees, moat and ambient
sounds) and turns it into a dead city under a cold moon: greens wither to grey-brown,
everything loses colour and light, a cold blue-violet haze is mixed in, and the moat
turns to black water. Run it again after changing the palette. It also repaints the
Prontera Castle stage card as the Glast Heim card:

    python3 -m pip install pillow numpy
    python3 scripts/build-glast-heim-map.py
"""

import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02" / "assets"
SOURCE = ROOT / "maps" / "prt_throne"
NAME = "glast_01"
TARGET = ROOT / "maps" / NAME

COPY = ("walk.bin", "altitude.bin", "cells.bin", "heights.bin", "walls.bin",
        "models.bin", "shadow.png", "light.png", "ambient.json")

HAZE = np.array([0.3, 0.32, 0.5], np.float32)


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


def ruin(image, hue=35.0, pull=0.8, sat=0.38, value=0.6, haze=0.22):
    """Wither greens to grey-brown, drain colour and light, and mix in a cold haze."""
    rgba = np.asarray(image.convert("RGBA"), np.float32) / 255
    h, s, v = rgb_to_hsv(rgba[..., :3])
    weight = np.clip(1 - np.abs(h - 115) / 85, 0, 1) ** 0.6
    h = h + (hue - h) * weight * pull
    rgb = hsv_to_rgb(h, np.clip(s * sat, 0, 1), np.clip(v * value, 0, 1))
    rgb = rgb * (1 - haze) + HAZE * rgb.mean(-1, keepdims=True) * 1.6 * haze
    out = np.concatenate([np.clip(rgb, 0, 1), rgba[..., 3:]], -1) * 255
    return Image.fromarray(out.astype(np.uint8))


def palettize(image):
    """Reduce a model texture to 255 dithered colours plus one transparent slot.

    The haze leaves the textures with many near-identical colours, so the full RGBA
    PNGs come out much larger than the prt_throne originals. The model textures only
    use fully opaque or fully transparent pixels, so a 256-colour palette keeps the
    cut-outs exact, and Floyd-Steinberg dithering hides the banding in dark gradients.
    """
    rgba = np.asarray(image.convert("RGBA"))
    alpha = rgba[..., 3]
    if not np.isin(alpha, (0, 255)).all():
        return image  # Soft edges would lose their alpha: keep this one as RGBA.
    clear = alpha == 0
    solid = rgba[~clear][:, :3]
    if not len(solid):
        return image
    exact, index = np.unique(solid, axis=0, return_inverse=True)
    if len(exact) <= 255:
        # Already fits: index every colour directly (Pillow's palette matching is approximate).
        colours = exact.flatten().tolist()
        pixels = np.full(alpha.shape, 255, np.uint8)
        pixels[~clear] = index.reshape(-1)
    else:
        sample = Image.fromarray(np.ascontiguousarray(solid.reshape(1, -1, 3)))
        colours = sample.quantize(255, method=Image.Quantize.MEDIANCUT).getpalette()[:255 * 3]
        colours += colours[:3] * (255 - len(colours) // 3)
        # While dithering, slot 255 repeats slot 0 so opaque pixels that land there keep their colour.
        lookup = Image.new("P", (1, 1))
        lookup.putpalette(colours + colours[:3])
        rgb = Image.fromarray(np.ascontiguousarray(rgba[..., :3]))
        pixels = np.asarray(rgb.quantize(palette=lookup, dither=Image.Dither.FLOYDSTEINBERG)).copy()
        pixels[pixels == 255] = 0
        pixels[clear] = 255
    colours += colours[:3] * (255 - len(colours) // 3)
    out = Image.frombytes("P", image.size, pixels.tobytes())
    # Keep the colour behind the cut-outs so texture filtering bleeds the same edge colour.
    behind = rgba[clear][0, :3].tolist() if clear.any() else colours[:3]
    out.putpalette(colours + behind)
    out.info["transparency"] = 255
    return out


def main():
    if TARGET.exists():
        shutil.rmtree(TARGET)
    (TARGET / "models").mkdir(parents=True)
    (TARGET / "water").mkdir()
    for name in COPY:
        shutil.copy2(SOURCE / name, TARGET / name)

    ruin(Image.open(SOURCE / "atlas.png")).save(TARGET / "atlas.png", optimize=True)
    ruin(Image.open(SOURCE / "minimap.png")).convert("RGB").save(TARGET / "minimap.png", optimize=True)

    models = json.loads((SOURCE / "models.json").read_text())
    for texture in models["textures"]:
        palettize(ruin(Image.open(SOURCE / texture), value=0.66)).save(TARGET / texture, optimize=True)
    # Cold moonlight with a dim blue-violet ambient fill.
    models["light"] = {**models["light"], "diffuse": [0.52, 0.55, 0.7], "ambient": [0.22, 0.2, 0.3]}
    if models.get("water"):
        models["water"] = {**models["water"], "waveHeight": 0.3, "waveSpeed": 1, "animSpeed": 1.5}
    (TARGET / "models.json").write_text(json.dumps(models, ensure_ascii=False, separators=(",", ":")))
    for frame in sorted((SOURCE / "water").glob("w*.jpg")):
        ruin(Image.open(frame), hue=250, pull=1, sat=0.35, value=0.32, haze=0.4).convert("RGB").save(
            TARGET / "water" / frame.name, quality=88)

    # Stage-select card: the Prontera castle illustration as a dead castle at night.
    ruin(Image.open(ROOT / "stages" / "prt_castle.jpg"), sat=0.3, value=0.5, haze=0.4).convert("RGB").save(
        ROOT / "stages" / "glast_heim.jpg", quality=88)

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
