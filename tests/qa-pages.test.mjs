import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { prepareQaPages } from "../qa-pages/runtime.mjs";
import { stagePages, buildQaPages } from "../scripts/stage-qa.mjs";
import { GAME_DIRECTORY, gameFingerprint, contentPlan } from "../scripts/game-content.mjs";

const a="a".repeat(40),b="b".repeat(40);
const blob=(file,sha=a)=>({path:file,sha,mode:"100644",type:"blob"});
const normal=[blob(`${GAME_DIRECTORY}/index.html`)];
test("QA runtime refuses upstream and normal entry paths before accessing storage or workers",async()=>{
  for(const location of [
    {hostname:"unknown-ai-game.github.io",pathname:"/ro-survivors-github-page/qa/"},
    {hostname:"irons163.github.io",pathname:"/ro-survivors-github-page/"},
  ]){
    const result=vm.runInNewContext(`(${prepareQaPages.toString()})({worker:'https://irons163.github.io/ro-survivors-github-page/qa/network-only-sw.js'})`,{URL,location});
    await assert.rejects(result,/QA 入口僅供下游/);
  }
});
test("only downstream QA publication fingerprints include the QA build inputs",()=>{
  for(const file of ["qa-pages/runtime.mjs","qa-pages/network-only-sw.js","scripts/stage-pages.mjs","scripts/stage-qa.mjs","scripts/qa-target.mjs","tests/qa/inject.mjs","package-lock.json"]){
    assert.equal(gameFingerprint([...normal,blob(file)]),gameFingerprint(normal));
    assert.notEqual(gameFingerprint([...normal,blob(file)],{includeQa:true}),gameFingerprint(normal,{includeQa:true}));
  }
  assert.equal(gameFingerprint([...normal,blob("docs/qa-tools.md")],{includeQa:true}),gameFingerprint(normal,{includeQa:true}));
  assert.throws(()=>gameFingerprint([blob("qa-pages/runtime.mjs")],{includeQa:true}),/empty/);
});

test("QA-only changes deploy to the downstream site and remain invisible to ordinary publication",async()=>{
  const before=[...normal,blob("qa-pages/runtime.mjs")],after=[...normal,blob("qa-pages/runtime.mjs",b)];
  const get=async url=>url.includes("/deployments?")?[{id:1,sha:a,ref:"dev",environment:"github-pages"}]
    :url.includes("/statuses?")?[{state:"success"}]:{truncated:false,tree:before};
  assert.equal((await contentPlan({get,repository:"irons163/ro-survivors-github-page",branch:"dev",entries:after,includeQa:true})).changed,true);
  assert.equal((await contentPlan({get,repository:"irons163/ro-survivors-github-page",branch:"dev",entries:after})).changed,false);
  await assert.rejects(contentPlan({get,repository:"Unknown-ai-game/ro-survivors-github-page",entries:after,includeQa:true}),/downstream-only/);
});

test("QA staging rejects upstream, main, and a nonempty output before modifying files",async()=>{
  const output=await mkdtemp(path.join(tmpdir(),"qa-staging-guard-"));
  try{
    await assert.rejects(stagePages({output,qa:true,repository:"Unknown-ai-game/ro-survivors-github-page",branch:"dev"}),/irons163\/dev/);
    await assert.rejects(stagePages({output,qa:true,repository:"irons163/ro-survivors-github-page",branch:"main"}),/irons163\/dev/);
    assert.deepEqual(await readdir(output),[]);
    await writeFile(path.join(output,"keep.txt"),"keep");
    await assert.rejects(stagePages({output}),/必須為空/);
    assert.equal(await readFile(path.join(output,"keep.txt"),"utf8"),"keep");
  }finally{await rm(output,{recursive:true,force:true});}
});

test("QA builder rejects another repository before emitting artifacts",async()=>{
  await assert.rejects(buildQaPages({repository:"someone/fork"}),/irons163/);
});

test("ordinary publication copies only the normal game and never generates QA",async()=>{
  const temp=await mkdtemp(path.join(tmpdir(),"qa-normal-publication-"));
  try{
    await mkdir(path.join(temp,GAME_DIRECTORY));
    await writeFile(path.join(temp,GAME_DIRECTORY,"index.html"),"normal game");
    const template="const SHELL = 'ro-shell-__SHELL__';\nconst ASSETS = 'ro-assets-__ASSETS__';\nconst PRECACHE = JSON.parse(atob('__PRECACHE__'));\nconst RELEASE = '__RELEASE__';\n";
    await writeFile(path.join(temp,GAME_DIRECTORY,"sw.js"),template);
    const output=path.join(temp,"output");
    await stagePages({sourceRoot:temp,output,repository:"Unknown-ai-game/ro-survivors-github-page",branch:"main"});
    assert.deepEqual((await readdir(output)).sort(),["index.html","sw.js"]);
    assert.equal(await readFile(path.join(output,"index.html"),"utf8"),"normal game");
    // Only the published copy gets cache versions; the source keeps its placeholders.
    const worker=await readFile(path.join(output,"sw.js"),"utf8");
    assert.match(worker,/const SHELL = 'ro-shell-[0-9a-f]{12}';/);
    assert.match(worker,/const ASSETS = 'ro-assets-[0-9a-f]{12}';/);
    assert.deepEqual(JSON.parse(Buffer.from(worker.match(/atob\('([^']+)'\)/)[1],"base64")),[["index.html",11,createHash("sha256").update("normal game").digest("hex")]]);
    assert.equal(await readFile(path.join(temp,GAME_DIRECTORY,"sw.js"),"utf8"),template);
  }finally{await rm(temp,{recursive:true,force:true});}
});
