import test from "node:test";
import assert from "node:assert/strict";
import {capturePendingPartyDamage,takePendingPartyDamage} from "../ro-survivors-frontend-2026-12-02/standalone-party-combat.js";

test("host echoes cannot erase local damage before the next outgoing hit report",()=>{
  const enemy={hp:90,netHp:100,dead:false};
  capturePendingPartyDamage(enemy);
  enemy.hp=Math.min(enemy.hp,100);enemy.netHp=enemy.hp;
  capturePendingPartyDamage(enemy);
  enemy.hp=Math.min(enemy.hp,100);enemy.netHp=enemy.hp;
  assert.equal(takePendingPartyDamage(enemy),10);
  assert.equal(takePendingPartyDamage(enemy),0,"the preserved hit is reported once");
});

test("multiple local hits survive intervening host damage and a local kill",()=>{
  const enemy={hp:90,netHp:100,dead:false};
  capturePendingPartyDamage(enemy);enemy.hp=80;enemy.netHp=80;
  enemy.hp-=5;
  assert.equal(takePendingPartyDamage(enemy),15);
  enemy.hp=0;enemy.dead=true;
  capturePendingPartyDamage(enemy);
  assert.equal(takePendingPartyDamage(enemy),75);
  assert.equal(takePendingPartyDamage(enemy),0);
});
