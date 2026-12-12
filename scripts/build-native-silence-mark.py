"""Import the red X used by the native silence.str effect."""

import argparse
import json
from pathlib import Path

from build_pyramid_assets import ASSETS, source_metadata
from ro_asset_packing import save_png
from ro_client_assets import Client

TEXTURE = "data/texture/effect/x.bmp"
EFFECT = "data/texture/effect/silence.str"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    client = Client(args.source.resolve())
    if b"x.bmp" not in client.read(EFFECT).lower():
        raise ValueError("Native silence effect does not reference the mark")
    mark = client.image(TEXTURE, transparent=True)
    name = "fxtex/tex_silence_mark.png"
    save_png(mark.crop(mark.getbbox()), ASSETS / name, source_metadata(f"{TEXTURE} via {EFFECT}"))

    path = ASSETS / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["fxTextures"]["tex_silence_mark"] = name
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
