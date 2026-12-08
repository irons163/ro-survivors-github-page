import assert from "node:assert/strict";
import { test } from "node:test";
import { nextBattleSpeed, resolveBattleAutoChoice, canSimplifyBattleDrop, battleControlKeys } from "../ro-survivors-frontend-2026-12-02/standalone-battle-controls.js";

test("party speed and skip controls stay absent before coop initialization while auto choices remain available",()=>{
  assert.deepEqual(battleControlKeys({standaloneParty:{}}),["autoPick","autoChest"]);
  assert.deepEqual(battleControlKeys({}),["speed","compact","autoPick","autoChest"]);
});

test("auto chest keeps replacement-only and special choices manual", () => {
  const game = {state:"levelup",autoChest:true,runItems:{slots:new Map([["artifact",{item:"old"}]])},
    hand:{chest:[{slot:"artifact",item:"replacement"}]}};
  const unexpected = () => assert.fail("Must not consume the offer");
  assert.equal(resolveBattleAutoChoice(game,"autoChest",{pickChest:unexpected,closePicker:unexpected}),false);
  game.hand={deity:["bash"]};game.autoPick=true;game.pendingLevelUps=1;
  assert.equal(resolveBattleAutoChoice(game,"autoPick",{pickLevel:unexpected,closePicker:unexpected}),false);
});

test("auto choice uses the latest hand and matching item refinements", () => {
  const choice={slot:"artifact",item:"current",refine:2};let closed=0,picked;
  const game={state:"levelup",autoChest:true,runItems:{slots:new Map([["artifact",{item:"current"}]])},
    hand:{chest:[{slot:"artifact",item:"replacement"},choice]},chooseChest:value=>picked=value};
  assert.equal(resolveBattleAutoChoice(game,"autoChest",{
    pickChest:(_game,choices)=>{assert.deepEqual(choices,[choice]);return choices[0]},closePicker:()=>closed++,
  }),true);
  assert.equal(picked,choice);assert.equal(closed,1);
});

test("drop simplification preserves roll decisions and unlock presentations", () => {
  for(const kind of ["gear","card","egg"]) {
    assert.equal(canSimplifyBattleDrop({kind}),true);
    assert.equal(canSimplifyBattleDrop({kind,roll:{}}),false);
    assert.equal(canSimplifyBattleDrop({kind,result:{}}),false);
  }
  for(const kind of ["dye","cosmetic"])assert.equal(canSimplifyBattleDrop({kind}),false);
  assert.deepEqual([1,2,3].map(nextBattleSpeed),[2,3,1]);
});
