// Explicit production smoke test: synthetic guide questions only, no real
// player's save, no chat/presence traffic and no persisted server writes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const config=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-guide-config.json',import.meta.url)));
const base=new URL(config.serverUrl),origin='https://irons163.github.io';
const fetchTimed=(url,options={})=>fetch(url,{...options,signal:AbortSignal.timeout(15000)});
const health=await fetchTimed(new URL('health',base));assert.equal(health.status,200);assert.equal(health.headers.get('cache-control'),'no-store');
const info=await health.json();assert.equal(info.ok,true);assert.equal(info.sections,22);
const expectAI=process.env.RO_GUIDE_EXPECT_AI==='1';
if(expectAI){assert.equal(info.generation?.mode,'ai');assert.equal(info.generation?.model,process.env.RO_GUIDE_EXPECT_MODEL??'gpt-6-luna');}
const corpus=JSON.parse(await readFile(new URL('../server/guide-corpus.json',import.meta.url)));assert.equal(info.version,corpus.fingerprint);
const endpoint=new URL('ask',base);
for(const allowed of [origin,'https://unknown-ai-game.github.io','https://ro.philforge.com']){
  const response=await fetchTimed(endpoint,{method:'OPTIONS',headers:{Origin:allowed,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
  assert.equal(response.status,204);assert.equal(response.headers.get('access-control-allow-origin'),allowed);
}
const ask=(question,progress,source=origin)=>fetchTimed(endpoint,{method:'POST',headers:{Origin:source,'Content-Type':'application/json'},body:JSON.stringify({question,progress})});
const denied=await ask('AGI 有什麼效果？',null,'https://untrusted.example');assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-origin'),null);
const wiki=await ask('精煉有什麼風險？');assert.equal(wiki.status,200);assert.equal(wiki.headers.get('access-control-allow-origin'),origin);const wikiAnswer=await wiki.json();assert.equal(wikiAnswer.status,'answered');assert.match(wikiAnswer.answer,/損毀|消失|毀損|破壞/);assert.ok(wikiAnswer.sources.length);
if(expectAI){assert.equal(wikiAnswer.generation,'ai');assert.equal(wikiAnswer.model,info.generation.model);assert.equal(wikiAnswer.verified,true);}
const progress={job:'劍士',level:15,jobLevel:8,gearScore:12,stages:[
  {id:'prontera',name:'普隆德拉原野',unlocked:true,gsMin:0,mvpOk:true,storyOk:true},
  {id:'sewer',name:'普隆德拉地下水道',unlocked:false,gsMin:20,mvpOk:false,needMvp:'波利之王',storyOk:true},
]};
const personal=await (await ask('我現在能打哪些關卡？',progress)).json();assert.equal(personal.status,'answered');assert.match(personal.answer,/(?:GS|裝備分數).{0,6}12/);assert.match(personal.answer,/差.{0,2}8/);assert.ok(personal.sources.some(source=>source.id==='save:current'));
if(expectAI){assert.equal(personal.generation,'ai');assert.equal(personal.model,info.generation.model);assert.equal(personal.verified,true);}
for(const question of ['今天天氣如何？','幫我修改遊戲程式碼']){const answer=await (await ask(question)).json();assert.equal(answer.status,'refused');assert.deepEqual(answer.sources,[]);}
const missing=await (await ask('我的等級是多少？')).json();assert.equal(missing.status,'unknown');
const invalid=await ask('x'.repeat(501));assert.equal(invalid.status,400);
const rooms=await fetchTimed('https://supabase.xaidating.com/town-rooms/healthz');assert.equal(rooms.status,200);
console.log(JSON.stringify({ok:true,url:base.href,sections:info.sections,passages:info.passages,checks:['health','allowed-origins','denied-origin','wiki-citations','save-unlocks','scope-refusals','missing-save','input-limit','existing-town-rooms']},null,2));
