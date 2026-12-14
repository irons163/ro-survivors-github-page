import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  CLOCK_TOWER_STAGE as stage, CLOCK_TOWER_NAME, CLOCK_TOWER_MONSTERS as monsters,
  CLOCK_TOWER_GEAR as gear, CLOCK_TOWER_TRAITS as traits, clockTowerText,
} from "../ro-survivors-frontend-2026-12-02/standalone-clock-tower.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = path => readFileSync(new URL(path, assets));
const json = path => JSON.parse(read(path));
const sha = file => createHash("sha256").update(read(file)).digest("hex");
const folder = "maps/c_tower2/";
const manifest = json("manifest.json");
const map = json(folder + "map.json");
const provenance = json(folder + "import-provenance.json");

test("Clock Tower uses the supplied minimap unchanged and the c_tower2 track", () => {
  assert.equal(stage.map, "c_tower2");
  assert.equal(map.source, stage.map);
  assert.equal(manifest.maps[stage.map], folder + "map.json");
  assert.equal(sha(folder + map.minimap), "5444d8efe12a369ea4076cb3b3fd2789f8bef56b690d138b84078b0e44708b2a");
  assert.equal(provenance.bgm.track, "60.mp3");
  assert.equal(sha(manifest.bgm[stage.bgm]), "f49b72aebfd5a12a3da926d0662ed5b25003efb744142508f0cc4941a476985f");
  for (const {file,sha256} of [...provenance.outputs,...provenance.sharedOutputs]) {
    assert.equal(sha(file), sha256, file);
  }
  assert.equal(json(folder + map.models).instances.length, 29);
  assert.equal(read(folder + map.cells).length, map.width * map.height * 8 * 4);
  assert.equal(read(folder + map.altitude.file).length, map.collision.w * map.collision.h * 4 * 4);
});

test("only connected cells in the pictured hall are playable, including both spawns", () => {
  const {w,h,file} = map.collision;
  const mask = read(folder + file);
  const [left,top] = provenance.map.sourceBoundsGAT;
  const {x0,y0,x1,y1} = map.minimapBounds;
  assert.deepEqual([x0+left,y0+top,x1+left,y1+top], [99,99,204,200]);
  assert.equal(mask.length,w*h);
  const cell = ([x,y]) => y*w+x;
  const source = (x,y) => cell([x-left,y-top]);
  assert.deepEqual(map.start,stage.start);
  assert.equal(cell(stage.start),source(185,146));
  const seen = new Set([cell(stage.start)]);
  for (const i of seen) {
    const x=i%w, y=Math.floor(i/w);
    assert.ok(x>=x0 && y>=y0 && x<x1 && y<y1);
    assert.equal(mask[i],1);
    for (const next of [i-w,i+w,i-1,i+1]) if (mask[next]) seen.add(next);
  }
  assert.equal(seen.size,7608);
  assert.equal(seen.size,mask.reduce((sum,value)=>sum+value,0));
  assert.ok(seen.has(cell(stage.mvpAt)));
  for (const point of [[150,112],[124,150],[150,183]]) assert.ok(seen.has(source(...point)));
  // Central shaft, four pillars, isolated northeast platform and exits.
  for (const point of [[150,150],[135,125],[164,125],[135,174],[164,174],[183,104],[150,98],[204,146],[150,200]]) {
    assert.equal(mask[source(...point)],0,point.join(","));
  }
});

test("Clock Tower has continuous waves, registered monsters, gear and eight-direction actions", () => {
  const ids = new Set([...stage.waves.flatMap(w=>w.pool), ...stage.bosses.map(b=>b.id)]);
  assert.deepEqual(ids, new Set(monsters.map(m=>m.id)));
  assert.equal(clockTowerText("zh-TW",CLOCK_TOWER_NAME),"艾爾帕蘭鐘塔");
  for (const {id,name,sprite=id} of monsters) {
    assert.ok(clockTowerText("zh-TW",name));
    assert.equal(traits[id].length,3);
    assert.ok(gear[id].length && gear[id].every(drop=>manifest.items[drop.id] && drop.rate>0));
    const {actions} = json(manifest.sprites[sprite]);
    for (const action of ["idle","walk","attack","hurt","die"]) {
      assert.equal(actions[action].dirs.length,8);
      for (const sound of Object.values(actions[action].sounds)) assert.ok(manifest.sounds[sound]);
    }
  }
  let elapsed=0;
  for (const wave of stage.waves) {
    assert.equal(wave.from,elapsed);
    assert.ok(wave.to>wave.from && wave.pool.length>0);
    elapsed=wave.to;
  }
  assert.equal(elapsed,stage.runLength);
  assert.equal(stage.bosses.at(-1).t+stage.mvpTime,stage.runLength);
});
