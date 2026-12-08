import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {contentPlan,githubGet,localGameTree} from "./game-content.mjs";
import {UPSTREAM_REPOSITORY} from "./ci-policy.mjs";

export const PUBLISHED_BRANCH="published";

export async function publishRelease({get,write,repository,sha,entries,branch="main"}){
  if(repository.toLowerCase()!==UPSTREAM_REPOSITORY.toLowerCase())throw new Error("Only the upstream project publishes the release channel");
  if(!/^[a-f0-9]{40}$/.test(sha))throw new Error("Invalid release revision");
  // Also permits publishing maintenance-only commits whose game bytes are
  // already live. No Pages redeployment or duplicate Bot announcement is needed.
  const plan=await contentPlan({get,repository,branch,entries});
  if(plan.changed)throw new Error("This game content has not been successfully deployed; release channel unchanged");
  let current;
  try{
    current=await get(`/repos/${repository}/git/ref/heads/${PUBLISHED_BRANCH}`);
  }catch(error){
    if(error.status!==404)throw error;
  }
  if(current){
    const previous=current.object?.sha;
    if(!/^[a-f0-9]{40}$/.test(previous))throw new Error("Invalid published branch revision");
    if(previous===sha)return {updated:false,sha};
    const comparison=await get(`/repos/${repository}/compare/${previous}...${sha}`);
    if(comparison.status!=="ahead")throw new Error("Published branch is ahead or diverged; refusing to overwrite it");
    await write("PATCH",`/repos/${repository}/git/refs/heads/${PUBLISHED_BRANCH}`,{sha,force:false});
  }else{
    await write("POST",`/repos/${repository}/git/refs`,{ref:`refs/heads/${PUBLISHED_BRANCH}`,sha});
  }
  return {updated:true,sha};
}

async function githubWrite(method,path,body){
  if(!process.env.GH_TOKEN)throw new Error("Missing release-channel write credential");
  const response=await fetch(`https://api.github.com${path}`,{
    method,headers:{Accept:"application/vnd.github+json","Content-Type":"application/json",Authorization:`Bearer ${process.env.GH_TOKEN}`,"X-GitHub-Api-Version":"2026-03-10"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(30000),redirect:"error",
  });
  if(!response.ok)throw new Error(`GitHub HTTP ${response.status} while publishing the release channel`);
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
    if(sha!==process.env.GITHUB_SHA)throw new Error("Checkout does not match the validated workflow revision");
    const result=await publishRelease({get:githubGet,write:githubWrite,repository:process.env.GITHUB_REPOSITORY??"",sha,entries:localGameTree(),branch:process.env.RO_CI_DEFAULT_BRANCH??"main"});
    console.log(`Published release channel: ${result.sha}; updated=${result.updated}.`);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
