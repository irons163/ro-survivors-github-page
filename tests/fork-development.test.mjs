import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
import {ciPolicy,UPSTREAM_REPOSITORY} from "../scripts/ci-policy.mjs";
import {syncForkMain} from "../scripts/sync-fork-main.mjs";

test("development mode publishes only changed dev content in a fork",()=>{
  for(const eventName of ["push","workflow_dispatch"]){
    for(const branch of ["main","dev","published","codex/feature"]){
      for(const gameChanged of [true,false,null]){
        const result=ciPolicy({repository:"irons163/ro-survivors-github-page",eventName,ref:`refs/heads/${branch}`,gameChanged,forkDevelopment:true});
        assert.deepEqual(result,{fullTests:false,deploy:branch==="dev"&&gameChanged===true});
      }
    }
  }
});

test("development mode cannot publish PRs or change upstream release routing",()=>{
  assert.deepEqual(ciPolicy({repository:"a/fork",eventName:"pull_request",ref:"refs/pull/1/merge",gameChanged:true,forkDevelopment:true}),{fullTests:false,deploy:false});
  for(const eventName of ["push","workflow_dispatch"]){
    assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY,eventName,ref:"refs/heads/main",gameChanged:true,forkDevelopment:true}),
      ciPolicy({repository:UPSTREAM_REPOSITORY,eventName,ref:"refs/heads/main",gameChanged:true}));
    assert.equal(ciPolicy({repository:UPSTREAM_REPOSITORY,eventName,ref:"refs/heads/dev",gameChanged:true,forkDevelopment:true}).deploy,false);
  }
});

test("a development fork can use dev as default while main remains a non-publishing mirror",()=>{
  for(const eventName of ["push","workflow_dispatch"]){
    for(const branch of ["main","dev","published","codex/feature"]){
      assert.deepEqual(ciPolicy({repository:"irons163/ro-survivors-github-page",eventName,ref:`refs/heads/${branch}`,
        defaultBranch:"dev",gameChanged:true,forkDevelopment:true}),{fullTests:false,deploy:branch==="dev"});
    }
  }
});

test("ordinary forks continue using published unless the mode is boolean true",()=>{
  for(const forkDevelopment of [undefined,false,"true"]){
    assert.equal(ciPolicy({repository:"a/fork",eventName:"push",ref:"refs/heads/published",gameChanged:true,forkDevelopment}).deploy,true);
    assert.equal(ciPolicy({repository:"a/fork",eventName:"push",ref:"refs/heads/dev",gameChanged:true,forkDevelopment}).deploy,false);
  }
});

function withFork(run){
  const directory=mkdtempSync(join(tmpdir(),"ro-dev-sync-"));
  const upstream=join(directory,"upstream"),origin=join(directory,"fork.git"),checkout=join(directory,"checkout");
  const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:"pipe"}).trim();
  try{
    mkdirSync(upstream);git(upstream,"init","-b","main");
    git(upstream,"config","user.name","CI fixture");git(upstream,"config","user.email","fixture@example.invalid");
    writeFileSync(join(upstream,"game.txt"),"A");git(upstream,"add",".");git(upstream,"commit","-m","Base");
    const initial=git(upstream,"rev-parse","HEAD");
    git(directory,"init","--bare","--initial-branch=main",origin);
    git(upstream,"push",origin,"HEAD:refs/heads/main","HEAD:refs/heads/dev");
    git(directory,"clone","--quiet",origin,checkout);
    git(checkout,"config","user.name","CI fixture");git(checkout,"config","user.email","fixture@example.invalid");
    run({git,upstream,origin,checkout,initial});
  }finally{rmSync(directory,{recursive:true,force:true});}
}

test("main sync fast-forwards without checking out or changing dev or dirty files",()=>{
  withFork(({git,upstream,origin,checkout,initial})=>{
    git(checkout,"switch","dev");writeFileSync(join(checkout,"feature.txt"),"unreleased");
    git(checkout,"add",".");git(checkout,"commit","-m","Development feature");
    git(checkout,"push","origin","HEAD:refs/heads/dev");
    const dev=git(checkout,"rev-parse","HEAD");writeFileSync(join(checkout,"dirty.txt"),"keep me");
    writeFileSync(join(upstream,"game.txt"),"B");git(upstream,"commit","-am","Upstream update");
    const target=git(upstream,"rev-parse","HEAD");
    assert.deepEqual(syncForkMain({cwd:checkout,upstream}),{updated:true,sha:target});
    assert.equal(git(origin,"rev-parse","refs/heads/main"),target);
    assert.equal(git(origin,"rev-parse","refs/heads/dev"),dev);
    assert.equal(git(checkout,"rev-parse","HEAD"),dev);
    assert.equal(readFileSync(join(checkout,"dirty.txt"),"utf8"),"keep me");
    assert.equal(readFileSync(join(checkout,"game.txt"),"utf8"),"A");
    assert.deepEqual(syncForkMain({cwd:checkout,upstream}),{updated:false,sha:target});
    assert.notEqual(initial,target);
  });
});

test("a diverged main is kept intact and must be preserved manually before migration",()=>{
  withFork(({git,upstream,origin,checkout,initial})=>{
    writeFileSync(join(checkout,"own.txt"),"my changes");git(checkout,"add",".");git(checkout,"commit","-m","Own main");
    git(checkout,"push","origin","HEAD:refs/heads/main");
    const own=git(checkout,"rev-parse","HEAD");
    writeFileSync(join(upstream,"game.txt"),"B");git(upstream,"commit","-am","Different upstream");
    assert.throws(()=>syncForkMain({cwd:checkout,upstream}),/保留 main、dev/);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),own);
    assert.equal(git(origin,"rev-parse","refs/heads/dev"),initial);
  });
});

test("workflow environment explicitly selects development routing",()=>{
  const directory=mkdtempSync(join(tmpdir(),"ro-dev-env-"));
  try{
    const output=join(directory,"out");
    const script=new URL("../scripts/ci-policy.mjs",import.meta.url);
    const result=spawnSync(process.execPath,[script.pathname],{encoding:"utf8",env:{...process.env,GITHUB_OUTPUT:output,
      RO_CI_REPOSITORY:"a/fork",RO_CI_EVENT_NAME:"push",RO_CI_REF:"refs/heads/dev",RO_CI_DEFAULT_BRANCH:"dev",RO_CI_GAME_CHANGED:"true",RO_FORK_DEVELOPMENT:"true"}});
    assert.equal(result.status,0,result.stderr);
    assert.equal(readFileSync(output,"utf8"),"full_tests=false\ndeploy=true\n");
  }finally{rmSync(directory,{recursive:true,force:true});}
});
