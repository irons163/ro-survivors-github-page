import {execFileSync,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

// Development forks keep main as a clean upstream mirror. Never merge or reset
// a diverged branch automatically, and never write dev or the working tree.
export function syncForkMain({cwd=process.cwd(),upstream="https://github.com/Unknown-ai-game/ro-survivors-github-page.git"}={}){
  const git=(...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:"pipe"}).trim();
  git("fetch","--no-tags",upstream,"refs/heads/main");
  const target=git("rev-parse","FETCH_HEAD");
  git("fetch","--no-tags","origin","refs/heads/main");
  const previous=git("rev-parse","FETCH_HEAD");
  if(target===previous)return {updated:false,sha:target};
  if(spawnSync("git",["merge-base","--is-ancestor",previous,target],{cwd,stdio:"pipe"}).status!==0){
    throw new Error("fork main 有獨有提交或已分岔；停止同步並保留 main、dev，請先人工整理。");
  }
  git("push","origin",`${target}:refs/heads/main`);
  return {updated:true,sha:target};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.env.RO_FORK_DEVELOPMENT!=="true")throw new Error("Development fork mode must be explicitly enabled");
    const result=syncForkMain();
    console.log(result.updated?`已快轉同步 main 至 ${result.sha}；dev 與測試站不變。`:"main 已與上游相同；dev 與測試站不變。");
  }catch(error){console.error(error.message);process.exitCode=1;}
}
