import test from 'node:test';
import assert from 'node:assert/strict';
import {guideEvaluationCases} from './fixtures/guide-evaluation-cases.mjs';

const accepts=(id,text)=>guideEvaluationCases.find(c=>c.id===id).checks.every(check=>check.test(text));
test('evaluation accepts observed correct paraphrases without requiring English stat names',()=>{
  assert.ok(accepts('keyword-base-stats','敏捷可縮短技能冷卻；體力提高最大 HP。'));
  assert.ok(accepts('natural-level-reset','本局等級每局從1開始；基本等級與裝備延續到下一次挑戰。'));
  assert.ok(!accepts('keyword-base-stats','今天的天氣非常晴朗。'));
});
test('gem crafting requires both distinct amounts, not the digits 100 inside 1000',()=>{
  assert.ok(accepts('natural-gem-craft','需要100粉塵與1000卡普拉點數。'));
  assert.ok(!accepts('natural-gem-craft','需要1000粉塵與1000卡普拉點數。'));
  assert.ok(!accepts('natural-gem-craft','需要100粉塵與100卡普拉點數。'));
});
