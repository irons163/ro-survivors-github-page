"""Import the native idle sprite used for the princess in the Glast Heim cutscenes."""

import argparse
import json
from pathlib import Path

from build_pyramid_assets import ASSETS, build_sprite
from ro_client_assets import Client

SPRITE = "npc_princess_traveler"
SOURCE = "data/sprite/npc/4_f_khellisia"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    target = ASSETS / "sprites/story"
    target.mkdir(parents=True, exist_ok=True)
    report = build_sprite(Client(args.source.resolve()), SPRITE, target, manifest,
                          source=SOURCE, folder="story", truecolor=True, states=("idle",))
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
