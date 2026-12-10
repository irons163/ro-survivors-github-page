"""Refresh the static shell cache after changing the shipped frontend."""

import base64
import hashlib
import json
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02"


def asset_identity(folder):
    """Version cache-first resources by their bytes, even with unchanged URLs."""
    digest = hashlib.sha256()
    for path in sorted(path for path in folder.rglob("*") if path.is_file() and not path.name.startswith(".")):
        digest.update(path.relative_to(folder).as_posix().encode())
        digest.update(b"\0")
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
    return digest.hexdigest()[:12]


def main():
    worker = ROOT / "sw.js"
    source = worker.read_text()
    pattern = r"const PRECACHE = JSON\.parse\(atob\('([^']+)'\)\);"
    match = re.search(pattern, source)
    if not match:
        raise SystemExit("Cannot locate the Service Worker shell manifest")
    original = json.loads(base64.b64decode(match[1]))
    paths = [entry[0] for entry in original]
    for name in ("standalone-news.js", "standalone-splash.css", "release.json", "standalone-pyramid-player.js", "standalone-pyramid-status.js", "standalone-pyramid.js", "standalone-orc-village.js", "standalone-labyrinth.js", "standalone-falcon.js", "standalone-jeweler.js", "standalone-content.js", "standalone-content.css",
                 "standalone-tower.js", "standalone-tower-runtime.js", "standalone-stage-state.js", "standalone-battle-controls.js",
                 "standalone-town.js", "standalone-town-captain.js", "standalone-town-network.js", "standalone-town-protocol.js", "standalone-town-camera.js",
                 "standalone-town-chat.js", "standalone-town-chat-feed.js", "standalone-town-chat-protocol.js", "standalone-town-whisper.js", "standalone-town-party.js", "standalone-town-party-protocol.js", "standalone-town-quick-party.js", "standalone-town-motion.js",
                 "standalone-town.css", "standalone-town-config.json", "vendor/supabase-client.js",
                 "standalone-town-rooms.js", "standalone-town-rooms-client.js", "standalone-town-rooms.css"):
        if name not in paths:
            paths.append(name)
    for name in ("standalone-pvp-build-access.js", "standalone-pvp-builds.js", "standalone-pvp-build-ui.js", "standalone-pvp-protocol.js", "standalone-pvp.js", "standalone-party-protocol.js", "standalone-party-client.js", "standalone-party-combat.js", "standalone-party-loot-feed.js", "standalone-party-healing.js", "standalone-party-chat.js", "standalone-party-invite.js", "standalone-party-ui.js", "standalone-party-window.js", "standalone-party-config.json", "standalone-party.css"):
        if name not in paths:
            paths.append(name)
    entries = []
    digest = hashlib.sha256()
    for name in paths:
        body = (ROOT / name).read_bytes()
        entries.append([name, len(body)])
        digest.update(name.encode())
        digest.update(b"\0")
        digest.update(body)
    payload = base64.b64encode(json.dumps(entries, separators=(",", ":")).encode()).decode()
    source = re.sub(pattern, "const PRECACHE = JSON.parse(atob('" + payload + "'));", source, count=1)
    source = re.sub(r"const SHELL = 'ro-shell-[^']+';", "const SHELL = 'ro-shell-" + digest.hexdigest()[:12] + "';", source, count=1)
    revision = asset_identity(ROOT / "assets")
    source = re.sub(r"const ASSETS = 'ro-assets-[^']+';", "const ASSETS = 'ro-assets-" + revision + "';", source, count=1)
    worker.write_text(source)
    print(f"Updated shell precache: {len(entries)} files, {sum(n for _, n in entries):,} bytes; assets {revision}")


if __name__ == "__main__":
    main()
