import { readFile, writeFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { battleIcons, eagerSheet } from "../ro-survivors-frontend-2026-12-02/standalone-startup-assets.js";

export const digest = body => createHash("sha256").update(body).digest("hex");
const game = fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url));

export async function startupEntries(root = game) {
  const assets = path.join(root, "assets");
  const manifest = JSON.parse(await readFile(path.join(assets, "manifest.json"), "utf8"));
  const read = file => {
    if (path.isAbsolute(file) || file.split("/").includes("..")) throw Error("Unsafe startup asset path");
    return readFile(path.join(assets, file));
  };
  const startup = new Set(Object.values(manifest.sprites));
  for (const [id, file] of Object.entries(manifest.sprites)) {
    if (!eagerSheet(id)) continue;
    const sprite = JSON.parse(await read(file));
    startup.add(path.posix.join(path.posix.dirname(file), sprite.image));
  }
  const battle = new Set([
    ...battleIcons.map(id => manifest.icons[id]),
    ...Object.values(manifest.items ?? {}).map(item => item.icon),
    ...Object.values(manifest.fxTextures ?? {}),
    ...Object.values(manifest.str ?? {}),
  ]);
  async function collect(files) {
    const entries = [];
    for (const file of [...files].sort()) {
      const body = await read(file);
      entries.push([file, file.endsWith(".json") ? { json: JSON.parse(body) }
        : { type: "image/png", base64: body.toString("base64") }]);
    }
    return entries;
  }
  // Upstream map metadata may name ambient sounds omitted from the web build.
  // Do not prefetch those directories or keep retrying missing clips in combat.
  const silentMaps = [];
  for (const [id, file] of Object.entries(manifest.maps ?? {})) {
    const map = JSON.parse(await read(file));
    if (!map.ambient) continue;
    const folder = path.posix.dirname(file);
    const { files } = JSON.parse(await read(path.posix.join(folder, map.ambient)));
    const available = await Promise.all(files.map(async clip => {
      const name = path.posix.join(folder, clip);
      if (path.isAbsolute(name) || name.split("/").includes("..")) throw Error("Invalid map sound path");
      try { return (await stat(path.join(assets, name))).isFile(); }
      catch (error) { if (error.code === "ENOENT") return false; throw error; }
    }));
    if (!available.some(Boolean)) silentMaps.push(id);
  }
  return { manifest, silentMaps, startup: await collect(startup), battle: await collect(battle) };
}

function packFiles(entries) {
  const packs = [];
  function encode(batch) {
    // Use .bin so a static host cannot silently decode the gzip before hashing.
    const body = gzipSync(JSON.stringify(Object.fromEntries(batch)), { level: 9 });
    if (body.length > 250000) {
      if (batch.length === 1) throw Error(`Oversized pack entry ${batch[0][0]}`);
      const half = Math.floor(batch.length / 2);
      encode(batch.slice(0, half));
      encode(batch.slice(half));
      return;
    }
    const sha256 = digest(body);
    packs.push({ file: `packs/startup-${sha256.slice(0, 16)}.bin`, sha256, body });
  }
  // The files range from tiny icons to long animation timelines. Estimate
  // compressed cost per entry, then enforce the exact bound in encode().
  let batch = [], bytes = 0;
  for (const entry of entries) {
    const estimate = gzipSync(JSON.stringify(entry)).length;
    if (batch.length && bytes + estimate > 250000) {
      encode(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(entry);
    bytes += estimate;
  }
  if (batch.length) encode(batch);
  if (packs.length > 32) throw Error("Too many startup packs");
  return packs;
}

export async function buildStartupPacks(root = game) {
  const { manifest, silentMaps, startup, battle } = await startupEntries(root);
  const assets = path.join(root, "assets"), directory = path.join(assets, "packs");
  await mkdir(directory, { recursive: true });
  const keep = new Set();
  const index = { version: 2, manifestHash: digest(JSON.stringify(manifest)), silentMaps };
  for (const [phase, entries] of Object.entries({ startup, battle })) {
    const packs = packFiles(entries);
    for (const pack of packs) {
      await writeFile(path.join(assets, pack.file), pack.body);
      keep.add(path.basename(pack.file));
    }
    index[phase] = { entries: entries.length, packs: packs.map(({ file, sha256 }) => ({ file, sha256 })) };
    console.log(`${phase}: ${entries.length} files in ${packs.length} packs (${packs.reduce((n, p) => n + p.body.length, 0)} bytes)`);
  }
  await writeFile(path.join(assets, "startup-packs.json"), JSON.stringify(index, null, 2) + "\n");
  for (const file of await readdir(directory)) {
    if (/^startup-[a-f0-9]{16}\.(json|bin)$/.test(file) && !keep.has(file)) await rm(path.join(directory, file));
  }
  return index;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildStartupPacks();
