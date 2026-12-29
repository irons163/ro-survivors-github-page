import assert from "node:assert/strict";
import test from "node:test";
import {upgrades} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rewards.js";
import {modifiers} from "../server/guild-war-data.mjs";

globalThis.document={createElement:()=>({relList:{supports:()=>true},getContext:()=>({})}),addEventListener(){},querySelectorAll:()=>[]};
globalThis.window={addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}})};
globalThis.localStorage={getItem(){},setItem(){}};
globalThis.location=new URL("http://localhost/");
const {g:skills,d:talents}=await import("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js");

test("shields that last until spent offer no duration upgrade",()=>{
  for(const id of ["safety_wall","kaupe"])assert.deepEqual(skills[id].create().aspects(),["cd"],id);
});

test("Eternal Wall adds two hits to Safety Wall",()=>{
  const node=talents["priest.0.s2af"],stats={ext:{wallHits:3}};
  node.stat(stats,1);
  assert.equal(stats.ext.wallHits,5);
  assert.equal(node.path,"safety_wall.a");
  assert.equal(node.mod,undefined);
});

test("siege play keeps the duration effects its battle service still runs",()=>{
  for(const id of ["safety_wall","kaupe"])assert.deepEqual(upgrades[id],["cd","duration"],id);
  assert.deepEqual(modifiers["priest.0.s2af"],{skill:"safety_wall",per:{duration:1}});
  assert.match(talents["priest.0.s2af"].siegeDesc(),/100%/);
});
