import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {appendFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

export const GAME_DIRECTORY="ro-survivors-frontend-2026-12-02";
// Staging fills in sw.js from this script, so changing it changes the published site.
export const PUBLISHED_BUILD_INPUTS=["scripts/precache.py"];

// Match the files staged by pages.yml, including removals and renamed assets.
export function gameFingerprint(entries,{includeQa=false}={}){
  if(!Array.isArray(entries))throw new Error("Missing game tree");
  const files=[];
  let gameFiles=0;
  const seen=new Set();
  for(const entry of entries){
    if(typeof entry.path!=="string")throw new Error("Invalid tree path");
    const game=entry.path.startsWith(`${GAME_DIRECTORY}/`) && !entry.path.startsWith(`${GAME_DIRECTORY}/backup-info/`);
    const qa=includeQa===true && (entry.path.startsWith("qa-pages/") ||
      ["scripts/stage-pages.mjs","tests/qa/inject.mjs","package-lock.json"].includes(entry.path));
    if((!game && !qa && !PUBLISHED_BUILD_INPUTS.includes(entry.path)) || entry.type==="tree")continue;
    if(entry.type!=="blob" || !["100644","100755","120000"].includes(entry.mode) || !/^[a-f0-9]{40}$/.test(entry.sha))throw new Error("Unsupported published game entry");
    if(seen.has(entry.path))throw new Error("Duplicate game path");
    seen.add(entry.path);
    if(game)gameFiles++;
    // Executable bits do not change static HTTP content; symlinks do.
    files.push([entry.path,entry.mode==="120000"?"symlink":"file",entry.sha]);
  }
  if(!gameFiles)throw new Error("Published game tree is empty");
  files.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  return createHash("sha256").update(JSON.stringify(files)).digest("hex");
}

export function localGameTree(cwd=process.cwd(),revision="HEAD"){
  return execFileSync("git",["ls-tree","-rz","--full-tree",revision],{cwd,encoding:"utf8",maxBuffer:16*1024*1024}).split("\0").filter(Boolean).map(record=>{
    const tab=record.indexOf("\t");
    const [mode,type,sha]=record.slice(0,tab).split(" ");
    return {mode,type,sha,path:record.slice(tab+1)};
  });
}

export async function lastSuccessfulDeployment(get,repository,branch){
  let unconfirmed=false;
  for(let page=1;page<=100;page++){
    const deployments=await get(`/repos/${repository}/deployments?environment=github-pages&per_page=100&page=${page}`);
    if(!Array.isArray(deployments))throw new Error("Invalid deployment list");
    for(const deployment of [...deployments].sort((a,b)=>b.id-a.id)){
      if(deployment.environment!=="github-pages" || (branch!==null && ![branch,`refs/heads/${branch}`].includes(deployment.ref)))continue;
      if(!Number.isSafeInteger(deployment.id) || !/^[a-f0-9]{40}$/.test(deployment.sha))throw new Error("Invalid deployment revision");
      const statuses=await get(`/repos/${repository}/deployments/${deployment.id}/statuses?per_page=1`);
      if(!Array.isArray(statuses))throw new Error("Invalid deployment statuses");
      if(statuses[0]?.state==="success")return deployment;
      if(!["failure","error"].includes(statuses[0]?.state))unconfirmed=true;
    }
    if(deployments.length<100){
      if(unconfirmed)throw new Error("No confirmed publication baseline; refusing to guess");
      return null;
    }
  }
  throw new Error("Deployment history limit reached; refusing to guess a baseline");
}

export async function contentPlan({get,repository,branch="main",entries,includeQa=false}){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repository))throw new Error("Invalid repository");
  if(includeQa && repository!=="irons163/ro-survivors-github-page")throw new Error("QA publication is downstream-only");
  const fingerprint=gameFingerprint(entries,{includeQa});
  const previous=await lastSuccessfulDeployment(get,repository,branch);
  if(!previous)return {changed:true,previousSha:null,fingerprint,reason:"first publication"};
  const tree=await get(`/repos/${repository}/git/trees/${previous.sha}?recursive=1`);
  if(tree.truncated!==false)throw new Error("Incomplete deployed tree; refusing to deploy");
  const changed=fingerprint!==gameFingerprint(tree.tree,{includeQa});
  return {changed,previousSha:previous.sha,fingerprint,reason:changed?"published game content changed":"published game content unchanged"};
}

export async function githubGet(path){
  const token=process.env.GH_TOKEN;
  const response=await fetch(`https://api.github.com${path}`,{
    headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10",...(token?{Authorization:`Bearer ${token}`}:{})},
    signal:AbortSignal.timeout(30000),redirect:"error",
  });
  if(!response.ok){
    const error=new Error(`GitHub HTTP ${response.status} while checking published content`);
    error.status=response.status;
    throw error;
  }
  return response.json();
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const branch=process.env.RO_CI_ALL_PAGE_REFS==="true"?null:process.env.RO_CI_DEFAULT_BRANCH??"main";
    const plan=await contentPlan({get:githubGet,repository:process.env.GITHUB_REPOSITORY??"",branch,entries:localGameTree(),
      includeQa:process.env.RO_CI_INCLUDE_QA_PAGES==="true"});
    if(process.argv.includes("--require-live") && plan.changed)throw new Error("正式版維護更新不能包含尚未上線的遊戲內容。 ");
    console.log(`Game publication: ${plan.reason}; deploy=${plan.changed}. Baseline: ${plan.previousSha??"none"}.`);
    if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`changed=${plan.changed}\n`);
  }catch(error){
    console.error(`Game content comparison failed; deployment blocked: ${error.message}`);
    process.exitCode=1;
  }
}
