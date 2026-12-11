import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GLAST_HEIM_WAVES, GLAST_HEIM_MOB_LEVELS, GLAST_HEIM_BOSS_LEVELS } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, assets)));
const manifest = json("manifest.json");
const data = readFileSync(new URL("../build/soul_linker-JI7_ZzFw.js", assets), "utf8");
const main = readFileSync(new URL("../build/main-B5fPZH1M.js", assets), "utf8");

test("Glast Heim follows Labyrinth Forest and unlocks after Baphomet at GS 460", () => {
  const ids = [...main.matchAll(/\{id:"([a-z_0-9]+)",name:"[^"]+",place:/g)].map(match => match[1]);
  assert.equal(ids[ids.indexOf("labyrinth") + 1], "glast_heim");
  assert.match(main, /\{id:"glast_heim",name:"Castillo de Glast Heim",place:"Al noroeste de Geffen",levels:"52–56",tier:3,gsMin:460,\.\.\.sn\("glast_heim"\)\}/);
  assert.match(data, /bosses:\[\{t:180,id:"abysmal_knight"\},\{t:360,id:"skeleton_general"\},\{t:540,id:"dark_lord"\}\]/);
});

test("Glast Heim plays on its own map with the Glast Heim BGM", () => {
  assert.equal(manifest.maps.glast_01, "maps/glast_01/map.json");
  assert.equal(json(manifest.maps.glast_01).name, "glast_01");
  assert.equal(manifest.bgm.glast, "bgm/glast.mp3");
  assert.match(data, /glast_heim:\{map:"glast_01",bgm:"glast",waves:glO,mobLevels:GLAST_HEIM_MOB_LEVELS,runLength:720,enemyLevels:GLAST_HEIM_BOSS_LEVELS,mobExp:1\.78,jobCap:50,/);
  assert.match(data, /glO=GLAST_HEIM_WAVES,/);
});

test("every Glast Heim regular has a sprite and counts as a Lv 52–56 monster for EXP on this stage only", () => {
  const regulars = new Set(GLAST_HEIM_WAVES.flatMap(wave => wave.pool));
  assert.deepEqual(Object.keys(GLAST_HEIM_MOB_LEVELS).sort(), [...regulars].sort());
  for (const [id, level] of Object.entries(GLAST_HEIM_MOB_LEVELS)) assert.ok(level >= 52 && level <= 56, id);
  for (const id of regulars) {
    const sprite = data.match(new RegExp(`Q\\(\\{id:"${id}",[^}]*?sprite:"([a-z_0-9]+)"`))?.[1] ?? id;
    assert.ok(manifest.sprites[sprite], `${id} uses missing sprite ${sprite}`);
  }
  assert.deepEqual(GLAST_HEIM_BOSS_LEVELS, { abysmal_knight: 54, skeleton_general: 55 });
  assert.match(data, /Q\(\{id:"dark_lord",name:"Dark Lord",level:56,/);
  // Other stages keep the shared monster levels.
  assert.match(data, /Q\(\{id:"skeleton",name:"Skeleton",level:26,/);
  assert.match(data, /Q\(\{id:"skeleton_general",name:"Skeleton General",level:27,/);
});

test("Glast Heim's gear drops carry a ★ effect", () => {
  const start = data.indexOf(",XO={");
  const xo = data.slice(start, data.indexOf("}", start));
  assert.match(xo, /2115:\["armor"\]/);
  assert.match(xo, /2614:\["hp"\]/);
});
