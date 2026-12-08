import {execFileSync,spawnSync} from "node:child_process";
import {appendFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

export function syncPublished({cwd=process.cwd(),branch="published",upstream="https://github.com/Unknown-ai-game/ro-survivors-github-page.git"}={}){
  const git=(...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:"pipe"}).trim();
  if(!["published","codex/published-validation"].includes(branch))throw new Error("同步僅管理正式版或驗證分支，不修改 main。 ");
  git("check-ref-format",`refs/heads/${branch}`);
  const found=spawnSync("git",["ls-remote","--exit-code","--heads",upstream,"refs/heads/published"],{cwd,encoding:"utf8"});
  if(found.status===2)return {updated:false,reason:"上游尚未發布 published 分支，略過同步。"};
  if(found.status!==0)throw new Error("無法查詢上游已發布版本；沒有同步 main。 "+(found.stderr??""));
  git("fetch","--no-tags",upstream,"refs/heads/published");
  const target=git("rev-parse","FETCH_HEAD");
  const current=spawnSync("git",["ls-remote","--exit-code","--heads","origin",`refs/heads/${branch}`],{cwd,encoding:"utf8"});
  if(![0,2].includes(current.status))throw new Error("無法確認自己的正式版分支，停止同步。 ");
  if(current.status===0){
    git("fetch","--no-tags","origin",`refs/heads/${branch}`);
    const previous=git("rev-parse","FETCH_HEAD");
    if(target===previous)return {updated:false,sha:target,branch,reason:"已是最新已發布版本，不需同步或重新部署。"};
    const ancestor=spawnSync("git",["merge-base","--is-ancestor",previous,target],{cwd,encoding:"utf8"});
    if(ancestor.status!==0)throw new Error("正式版分支已超前或分岔；保留原分支，請人工檢查。 ");
  }
  // Push the fetched release directly. The checkout, default branch and any
  // customized main commits remain untouched, including on the first sync.
  git("push","origin",`${target}:refs/heads/${branch}`);
  return {updated:true,sha:target,branch,reason:`已同步上游 published 正式版本至 ${branch}；main 保持原樣。`};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const result=syncPublished({branch:process.env.SYNC_BRANCH??"published"});
    console.log(result.reason);
    if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`updated=${result.updated}\nbranch=${result.branch??process.env.SYNC_BRANCH??"published"}\n`);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
