import test from "node:test";
import assert from "node:assert/strict";
import {validatePartyProfile,validatePartyTrip,validateBattleData,PARTY_DEFAULT_TRIP} from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

test("prototype accepts archived jobs and normal Prontera while rejecting malformed profile primitives",()=>{
  for(const job of ["swordsman","mage","acolyte","knight","soul_linker"])assert.ok(validatePartyProfile({name:"測試",look:{job,gender:"m",equip:{}}}));
  for(const job of ["unknown_job","../../evil",{},null,7])assert.equal(validatePartyProfile({name:"測試",look:{job,gender:"m"}}),null);
  assert.equal(validatePartyProfile({name:"測試",look:{job:"mage",gender:"m",promotion:{toString:null}}}),null);
  assert.equal(validatePartyProfile({name:"<img src=x>",look:{job:"mage",gender:"m"}}),null);
  assert.ok(validatePartyTrip(PARTY_DEFAULT_TRIP));
  assert.equal(validatePartyTrip({...PARTY_DEFAULT_TRIP,stage:"endless"}),null);
  assert.equal(validatePartyTrip({...PARTY_DEFAULT_TRIP,diff:{...PARTY_DEFAULT_TRIP.diff,count:100}}),null);
});

test("battle envelopes reject nested malformed tuples and unsafe numeric values",()=>{
  const sample={k:"mobs",n:[],u:[],d:[],g:[],pn:[],pg:[],e:[1,0,5,0,0,0,0]};
  assert.equal(validateBattleData(sample),true);
  for(const patch of [{n:[1]},{u:[null]},{d:[{}]},{pn:[{}]},{pg:[[]]},{e:[Infinity]}])assert.equal(validateBattleData({...sample,...patch}),false);
  assert.equal(validateBattleData({k:"me",x:Infinity,y:0,f:0,hp:1,mhp:1}),false);
  assert.equal(validateBattleData({k:"hits",h:[[1,NaN]]}),false);
  assert.equal(validateBattleData(JSON.parse('{"k":"help","x":1,"y":1,"h":{"src":"blessing","__proto__":{}}}')),false);
});
