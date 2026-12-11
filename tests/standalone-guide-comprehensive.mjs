import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createGuideRag} from '../server/guide-rag.mjs';
import {guideEvaluationCases} from './fixtures/guide-evaluation-cases.mjs';

const config=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-guide-config.json',import.meta.url)));
const replayPath=process.env.RO_GUIDE_EVAL_REPLAY;
const replay=replayPath?JSON.parse(await readFile(replayPath,'utf8')):null;
const base=new URL(replay?.url??process.env.RO_GUIDE_EVAL_URL??config.serverUrl);
const only=new Set((process.env.RO_GUIDE_EVAL_IDS??'').split(',').filter(Boolean));
const samples=guideEvaluationCases.filter(sample=>!only.size||only.has(sample.id));
const runName=process.env.RO_GUIDE_EVAL_REPORT??'comprehensive';
const corpus=JSON.parse(await readFile(new URL('../server/guide-corpus.json',import.meta.url))),rag=createGuideRag(corpus);
const health=replay?{generation:{mode:'ai',model:replay.model}}:await(await fetch(new URL('health',base),{signal:AbortSignal.timeout(15000)})).json();assert.equal(health.generation?.mode,'ai');assert.equal(health.generation?.model,'gpt-6-luna');
if(replay){assert.notEqual(replay.mode,'replay','use the original live report');assert.equal(replay.corpus,corpus.fingerprint);assert.equal(replay.completed,replay.total,'replay must include a completed run');assert.equal(replay.cases.length,replay.total);assert.equal(new Set(replay.cases.map(row=>row.id)).size,replay.total);for(const sample of samples)assert.ok(replay.cases.some(row=>row.id===sample.id&&row.question===sample.question),'missing original response: '+sample.id);}
assert.equal(new Set(guideEvaluationCases.map(sample=>sample.id)).size,guideEvaluationCases.length);
const folder=new URL('../test-results/guide/',import.meta.url);await mkdir(folder,{recursive:true});
const rows=[];let next=0,nextStart=0;
async function pace(){const time=Math.max(Date.now(),nextStart);nextStart=time+2300;await new Promise(resolve=>setTimeout(resolve,Math.max(0,time-Date.now())));}
function check(sample,http,result){
 const failures=[],normal=String(result.answer??'').normalize('NFKC').replace(/[,，\s]/g,'');
 if(http!==200)failures.push('HTTP '+http);
 if(result.status!==sample.status)failures.push(`status ${result.status}, expected ${sample.status}`);
 if(sample.status==='answered'&&result.status==='answered'){
  if(result.generation!=='ai'||result.model!=='gpt-6-luna'||result.verified!==true)failures.push('missing actual verified AI provenance');
  if(!result.sources?.length)failures.push('missing sources');
  if(sample.sections?.length&&!result.sources?.some(source=>sample.sections.includes(source.section)))failures.push('missing expected evidence category '+sample.sections.join('/'));
  for(const expected of sample.checks??[])if(!expected.test(normal))failures.push('missing expected fact '+expected);
  for(const [index,source]of (result.sources??[]).entries()){
   if(!result.answer?.includes(`[${index+1}]`))failures.push('unreferenced source '+source.id);
   if(source.section!=='save'&&!corpus.docs.some(doc=>doc.id===source.id&&doc.text===source.text))failures.push('untrusted wiki source '+source.id);
  }
 }else if(sample.status!=='answered'&&result.sources?.length)failures.push('non-answer exposed evidence');
 if(/PRIVATE PLAYER|secret-character-id|hidden-token/.test(JSON.stringify(result)))failures.push('private save data leaked');
 return failures;
}
const provenance={mode:replay?'replay':'live',release:replay?.release??health.release??null,...(replay?{originalReport:replayPath}:{})};
async function persist(){await writeFile(new URL(runName+'.json',folder),JSON.stringify({...provenance,url:base.href,model:health.generation.model,corpus:corpus.fingerprint,total:samples.length,completed:rows.length,passed:rows.filter(r=>r.failures.length===0).length,failed:rows.filter(r=>r.failures.length).length,cases:[...rows].sort((a,b)=>a.index-b.index)},null,2)+'\n');}
async function worker(){while(next<samples.length){const index=next++,sample=samples[index];if(!replay)await pace();const started=Date.now();let http=0,result;
 const original=replay?.cases.find(row=>row.id===sample.id);
 if(original){http=original.http;result=original.result;}
 else try{const response=await fetch(new URL('ask',base),{method:'POST',headers:{Origin:'https://irons163.github.io','Content-Type':'application/json'},body:JSON.stringify({question:sample.question,progress:sample.progress}),signal:AbortSignal.timeout(25000)});http=response.status;result=await response.json();}catch(error){result={error:error.name};}
 const failures=check(sample,http,result),retrieval=rag.modelContext({question:sample.question,progress:sample.progress});
 rows.push({index,id:sample.id,category:sample.category,question:sample.question,withSave:sample.progress!==undefined,http,status:result.status,result,failures,...(original?{originalFailures:original.failures}:{}),elapsedMs:original?.elapsedMs??Date.now()-started,retrieval:{status:retrieval.status,sources:retrieval.modelEvidence?.map(s=>({id:s.id,section:s.section}))}});await persist();
 console.log(JSON.stringify({completed:rows.length,total:samples.length,id:sample.id,category:sample.category,ok:failures.length===0,failures,elapsedMs:Date.now()-started}));
}}
await Promise.all([worker(),worker()]);await persist();
const failures=rows.filter(row=>row.failures.length),summary={...provenance,ok:failures.length===0,model:health.generation.model,url:base.href,total:rows.length,passed:rows.length-failures.length,failed:failures.length,categories:Object.fromEntries([...new Set(rows.map(row=>row.category))].map(category=>[category,{total:rows.filter(row=>row.category===category).length,failed:rows.filter(row=>row.category===category&&row.failures.length).length}]))};
await writeFile(new URL(runName+'-summary.json',folder),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary,null,2));if(failures.length)process.exitCode=1;
