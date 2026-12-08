import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { ORC_VILLAGE_MONSTERS, ORC_VILLAGE_WAVES, registerOrcVillageGearDrops } from "../ro-survivors-frontend-2026-12-02/standalone-orc-village.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = path => readFileSync(new URL(path, assets));
const json = path => JSON.parse(read(path));
const manifest = json("manifest.json");
const folder = "maps/gef_fild10/", map = json(folder + "map.json");
const provenance = json(folder + "import-provenance.json");
const data = readFileSync(new URL("build/soul_linker-JI7_ZzFw.js", assets.href.replace(/assets\/$/, "")), "utf8");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

test("every shipped Orc Village output is covered by the client import provenance", () => {
  assert.equal(provenance.installer, "RAGNAROK_261002.exe");
  assert.deepEqual(provenance.missing, []);
  const files = [];
  function collect(relative) {
    for (const entry of readdirSync(new URL(relative, assets), { withFileTypes: true })) {
      const path = relative + entry.name;
      if (entry.isDirectory()) collect(path + "/");
      else if (entry.name !== "import-provenance.json") files.push(path);
    }
  }
  for (const directory of [folder, "sprites/orc_village/", "sounds/orc_village/"]) collect(directory);
  files.push("bgm/orc_village.mp3");
  assert.deepEqual(provenance.outputs.map(output => output.file).sort(), files.sort());
  for (const output of [...provenance.outputs, ...provenance.sharedOutputs]) {
    const bytes = read(output.file);
    assert.equal(bytes.length, output.bytes, output.file);
    assert.equal(sha(bytes), output.sha256, output.file);
  }
  assert.ok(provenance.sources.some(source => source.file.endsWith("/" + map.minimapSource)));
});

test("Orc Village uses the native gef_fild10 map and its own client BGM", () => {
  assert.equal(map.name, "gef_fild10");
  assert.equal(map.source, "gef_fild10");
  assert.equal(map.ambient, null);
  assert.deepEqual([map.width, map.height, map.collision.w, map.collision.h], [200, 200, 400, 400]);
  for (const file of ["gef_fild10.gnd", "gef_fild10.gat", "gef_fild10.rsw"]) {
    assert.ok(provenance.sources.some(source => source.file.endsWith("/data/" + file)), file);
  }
  assert.equal(provenance.bgm.track, "35.mp3");
  const bgm = read(manifest.bgm.orc_village);
  assert.ok(provenance.sources.some(source => source.file === "extracted/app/BGM/35.mp3" && source.sha256 === sha(bgm)));
  assert.match(data, /orc_village:\{map:"gef_fild10",bgm:"orc_village",waves:orO,/);
  assert.match(data, /orO=ORC_VILLAGE_WAVES,/);
});

test("Orc Village waves only spawn orcs with client sprites", () => {
  const added = new Set(ORC_VILLAGE_MONSTERS.map(monster => monster.id));
  for (const monster of provenance.monsters) {
    assert.ok(added.has(monster.id));
    assert.equal(manifest.sprites[monster.id], `sprites/orc_village/${monster.id}.json`);
  }
  for (const wave of ORC_VILLAGE_WAVES) {
    for (const id of wave.pool) {
      assert.match(id, /^orc_/, id);
      assert.ok(manifest.sprites[id], id);
    }
  }
  const table = { kobold_3: [{ id: 1, rate: 2 }], goblin_archer: [{ id: 3, rate: 4 }] };
  registerOrcVillageGearDrops(table);
  assert.deepEqual(table.orc_baby, table.kobold_3);
  assert.notEqual(table.orc_baby, table.kobold_3);
  assert.deepEqual(table.orc_archer, table.goblin_archer);
});

test("the stage banner gives Orc Hero's tall plume room so his body matches the other MVPs", () => {
  const build = new URL("../build/", assets);
  const main = readFileSync(new URL("main-B5fPZH1M.js", build), "utf8");
  const css = readFileSync(new URL("main-hOcO6pzu.css", build), "utf8");
  assert.match(main, /<span class="stg-banner-mvp" data-mvp="\$\{p\.mvp\.id\}">/);
  assert.match(css, /\.stg-banner-mvp img\{max-height:176px;image-rendering:pixelated\}\.stg-banner-mvp\[data-mvp=orc_hero\] img\{max-height:236px\}/);
  assert.match(css, /\.stg-banner-mvp img\{max-height:136px\}\.stg-banner-mvp\[data-mvp=orc_hero\] img\{max-height:182px\}\}/);
});
