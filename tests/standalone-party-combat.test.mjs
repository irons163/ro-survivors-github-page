import test from "node:test";
import assert from "node:assert/strict";
import {capturePendingPartyDamage,takePendingPartyDamage,createSharedPartyLoot} from "../ro-survivors-frontend-2026-12-02/standalone-party-combat.js";

test("each participant receives one full copy and reconnect receipts cannot duplicate it",()=>{
  const players=Array.from({length:3},()=>{
    const awards=[],game={netGot:(...args)=>awards.push(args)};
    return {awards,loot:createSharedPartyLoot(game)};
  });
  for(const kind of ["loot","card","egg","meat"]){
    const receipt={id:'shared-'+kind,kind,ref:1101,quality:2,value:10,src:'poring'};
    for(const player of players){
      assert.equal(player.loot.receive(receipt),true);
      assert.equal(player.loot.receive({...receipt}),false);
      assert.deepEqual(player.awards.at(-1).slice(0,4),[kind,10,1101,2]);
      assert.deepEqual(player.awards.at(-1)[4],{sharedPartyLoot:true},"shared drops use the non-blocking corner feed");
    }
  }
  assert.deepEqual(players.map(player=>player.awards.length),[4,4,4]);
});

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
