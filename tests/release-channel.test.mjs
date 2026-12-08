import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {publishRelease} from "../scripts/publish-release.mjs";
import {syncPublished} from "../scripts/sync-published.mjs";
import {GAME_DIRECTORY} from "../scripts/game-content.mjs";
import {UPSTREAM_REPOSITORY} from "../scripts/ci-policy.mjs";

const a="a".repeat(40),b="b".repeat(40),c="c".repeat(40);
const entries=[{path:`${GAME_DIRECTORY}/index.html`,mode:"100644",type:"blob",sha:a}];
const missing=()=>{const error=new Error("Not found");error.status=404;throw error;};

function releaseFixture({current=null,status="ahead",tree=entries}={}){
  const writes=[];
  const get=async path=>{
    if(path.includes("/deployments?"))return [{id:1,sha:b,ref:"main",environment:"github-pages"}];
    if(path.includes("/statuses?"))return [{state:"success"}];
    if(path.includes("/git/trees/"))return {truncated:false,tree};
    if(path.includes("/git/ref/"))return current?{object:{sha:current}}:missing();
    if(path.includes("/compare/"))return {status};
    assert.fail(path);
  };
  return {writes,input:{get,write:async(...args)=>writes.push(args),repository:UPSTREAM_REPOSITORY,sha:a,entries}};
}

test("a manual maintenance release can initialize published without redeploying unchanged game content",async()=>{
  const {input,writes}=releaseFixture();
  assert.deepEqual(await publishRelease(input),{updated:true,sha:a});
  assert.deepEqual(writes,[["POST",`/repos/${UPSTREAM_REPOSITORY}/git/refs`,{ref:"refs/heads/published",sha:a}]]);
});

test("published advances only by fast-forward and repeated publication does not write again",async()=>{
  const {input,writes}=releaseFixture({current:c});
  await publishRelease(input);
  assert.deepEqual(writes,[["PATCH",`/repos/${UPSTREAM_REPOSITORY}/git/refs/heads/published`,{sha:a,force:false}]]);
  const same=releaseFixture({current:a});
  assert.deepEqual(await publishRelease(same.input),{updated:false,sha:a});
  assert.deepEqual(same.writes,[]);
});

test("a newer or diverged published channel is never overwritten",async()=>{
  for(const status of ["behind","diverged","identical"]){
    const {input,writes}=releaseFixture({current:c,status});
    await assert.rejects(publishRelease(input),/refusing to overwrite/);
    assert.deepEqual(writes,[]);
  }
});

test("unpublished game bytes and an absent successful deployment cannot advance published",async()=>{
  const changed=releaseFixture({tree:[{...entries[0],sha:c}]});
  await assert.rejects(publishRelease(changed.input),/not been successfully deployed/);
  assert.deepEqual(changed.writes,[]);
  const first=releaseFixture();
  first.input.get=async()=>[];
  await assert.rejects(publishRelease(first.input),/not been successfully deployed/);
  assert.deepEqual(first.writes,[]);
});

test("forks and unexpected GitHub failures cannot publish the upstream channel",async()=>{
  const fixture=releaseFixture();
  await assert.rejects(publishRelease({...fixture.input,repository:"another/fork"}),/Only the upstream/);
  const original=fixture.input.get;
  fixture.input.get=async path=>{
    if(path.includes("/git/ref/")){const error=new Error("GitHub HTTP 403");error.status=403;throw error;}
    return original(path);
  };
  await assert.rejects(publishRelease(fixture.input),/403/);
  assert.deepEqual(fixture.writes,[]);
});

function withFork(run,{published=true,branch="main"}={}){
  const directory=mkdtempSync(join(tmpdir(),"ro-published-sync-"));
  const upstream=join(directory,"upstream"),origin=join(directory,"fork.git"),checkout=join(directory,"checkout");
  mkdirSync(upstream);
  const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:"pipe"}).trim();
  try{
    git(upstream,"init","-b","main");git(upstream,"config","user.name","CI test");git(upstream,"config","user.email","ci-test@example.invalid");
    writeFileSync(join(upstream,"game.txt"),"released A");
    git(upstream,"add",".");git(upstream,"commit","-m","Release A");
    const initial=git(upstream,"rev-parse","HEAD");
    if(published)git(upstream,"branch","published");
    git(directory,"init","--bare",`--initial-branch=${branch}`,origin);
    git(upstream,"push",origin,`HEAD:refs/heads/${branch}`);
    git(directory,"clone","--quiet",origin,checkout);
    git(checkout,"config","user.name","CI test");git(checkout,"config","user.email","ci-test@example.invalid");
    const commit=(text)=>{
      writeFileSync(join(upstream,"game.txt"),text);git(upstream,"commit","-am",text);return git(upstream,"rev-parse","HEAD");
    };
    run({git,upstream,origin,checkout,initial,commit,branch});
  }finally{rmSync(directory,{recursive:true,force:true});}
}

test("Auto Sync creates and advances published without changing the checked-out main",()=>{
  withFork(({git,upstream,origin,checkout,initial,commit})=>{
    const released=commit("released B");
    assert.equal(syncPublished({cwd:checkout,upstream}).updated,true);
    assert.equal(git(origin,"rev-parse","refs/heads/published"),initial);
    git(upstream,"branch","-f","published",released);
    commit("unreleased C");
    assert.equal(syncPublished({cwd:checkout,upstream}).sha,released);
    assert.equal(git(origin,"rev-parse","refs/heads/published"),released);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),initial);
    assert.equal(git(checkout,"rev-parse","HEAD"),initial);
    assert.equal(readFileSync(join(checkout,"game.txt"),"utf8"),"released A");
    assert.equal(syncPublished({cwd:checkout,upstream}).updated,false);
  });
});

test("a missing release channel never falls back to main",()=>{
  withFork(({git,upstream,checkout,initial,commit})=>{
    commit("unreleased B");
    assert.equal(syncPublished({cwd:checkout,upstream}).updated,false);
    assert.equal(git(checkout,"rev-parse","HEAD"),initial);
  },{published:false});
});

test("customized or unpublished main commits do not block release synchronization and are never overwritten",()=>{
  withFork(({git,upstream,origin,checkout,initial})=>{
    writeFileSync(join(checkout,"custom.txt"),"my changes");git(checkout,"add",".");git(checkout,"commit","-m","Fork customization");
    git(checkout,"push","origin","HEAD:refs/heads/main");
    const own=git(checkout,"rev-parse","HEAD");
    assert.equal(syncPublished({cwd:checkout,upstream}).updated,true);
    assert.equal(git(origin,"rev-parse","refs/heads/published"),initial);
    assert.equal(git(checkout,"rev-parse","HEAD"),own);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),own);
    assert.equal(readFileSync(join(checkout,"custom.txt"),"utf8"),"my changes");
  });
});

test("customized or ahead published branches are kept intact",()=>{
  withFork(({git,upstream,origin,checkout,initial,commit})=>{
    const released=commit("released B");git(upstream,"branch","-f","published",released);
    writeFileSync(join(checkout,"custom.txt"),"my changes");git(checkout,"add",".");git(checkout,"commit","-m","Customized release");
    const own=git(checkout,"rev-parse","HEAD");
    git(checkout,"push","origin","HEAD:refs/heads/published");
    assert.throws(()=>syncPublished({cwd:checkout,upstream}),/保留原分支/);
    assert.equal(git(origin,"rev-parse","refs/heads/published"),own);
    assert.equal(git(checkout,"rev-parse","HEAD"),own);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),initial);
  });
  withFork(({git,upstream,origin,checkout,initial,commit})=>{
    const released=commit("released B");git(upstream,"branch","-f","published",released);
    syncPublished({cwd:checkout,upstream});
    git(upstream,"branch","-f","published",initial);
    assert.throws(()=>syncPublished({cwd:checkout,upstream}),/保留原分支/);
    assert.equal(git(origin,"rev-parse","refs/heads/published"),released);
  });
});

test("feature-branch verification manages only the reserved validation branch",()=>{
  withFork(({git,upstream,origin,checkout,initial})=>{
    assert.equal(syncPublished({cwd:checkout,upstream,branch:"codex/published-validation"}).updated,true);
    assert.equal(git(origin,"rev-parse","refs/heads/codex/published-validation"),initial);
    assert.equal(git(origin,"for-each-ref","--format=%(refname)","refs/heads/published"),"");
    assert.equal(git(origin,"rev-parse","refs/heads/main"),initial);
    assert.throws(()=>syncPublished({cwd:checkout,upstream,branch:"main"}),/不修改 main/);
  });
});
