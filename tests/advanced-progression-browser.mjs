import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = new URL("../", import.meta.url);
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(repo) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game server did not start")), 10000);
    server.stdout.on("data", bytes => {
      const match = String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://**", route => route.abort());
  const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: main + `
    window.verifyAdvancedProgression = async () => {
      const close = (actual,expected,label) => {
        if(Math.abs(actual-expected)>1e-8)throw Error(label+": "+actual+" versus "+expected);
      };
      const jobs = ["knight","crusader","wizard","sage","hunter","bard","priest","monk",
        "assassin","rogue","blacksmith","alchemist"];
      const report = [];
      for (const job of jobs) {
        for (const gender of job==="bard"?["m","f"]:["m"]) {
          const character = {
            ...OI(job,true),job,id:"advanced-progression",name:"進階成長",slot:0,
            look:{gender,hair:1,hairColor:0,cloth:0},record:II(),level:99,
            jobLevel:70,jobExp:7,stats:{str:32,agi:24,vit:20,int:30,dex:18,luk:8},
            glastRescued:true,advancedJob:glastAdvancement({job,look:{gender}}).id,
          };
          const oldSave = BI(JSON.parse(JSON.stringify(character)));
          if(oldSave.jobLevel!==70||oldSave.jobExp!==7)throw Error("Legacy progression changed");
          const ordinary = {...oldSave,advancedJob:undefined};
          const before = K5(ordinary), after = K5(oldSave);
          if(Math.abs(after.maxHp-before.maxHp*1.25)>1)throw Error("HP bonus "+job);
          for(const key of ["powerMelee","powerRanged","powerMagic","powerHybrid",
            "jumpMelee","jumpRanged","jumpMagic","jumpHybrid"])close(after[key],before[key]*1.25,key);
          if(K5({...ordinary,advancedJob:"invalid"}).maxHp!==before.maxHp)throw Error("Invalid advancement got bonus");
          const experience = new Iw(oldSave);
          let gain = 0;
          for(let level=70;level<100;level++)gain+=xh(level);
          experience.addJob(gain);
          if(experience.jobMax!==100||experience.jobLevel!==100)throw Error("Could not grow beyond 70");
          if(Rk(job,100,job)-Rk(job,70,job)!==30)throw Error("Missing talent points");
          io(oldSave);
          const result=Rw(oldSave,{
            skipped:true,win:false,time:0,kills:0,bossKills:0,mvps:[],baseExp:0,jobExp:gain,
            loot:[],cards:[],eggs:[],
          });
          const loaded=st(oldSave.id);
          if(loaded.jobLevel!==100||result.talentPoints!==30)throw Error("Settlement did not preserve 100");
          report.push(character.advancedJob);
        }
      }
      const hero=st("advanced-progression");
      Gt.hide();
      document.getElementById("splash").classList.add("hidden");
      await Zi(hero,undefined,An,"glast_heim");
      await W.world3d.whenReady();
      if(W.charExp.jobCap!==100||W.charExp.jobMax!==100)throw Error("Stage cap did not follow advancement");
      const first=W.stats;
      W.recomputeStats();
      close(W.stats.maxHp,first.maxHp,"recompute HP");
      close(W.stats.powerMagic,first.powerMagic,"recompute magic");
      const start=W.startStats(),panel=K5(hero);
      close(start.maxHp,panel.maxHp,"panel HP");
      close(start.powerMelee,panel.powerMelee,"panel damage");
      return report;
    };
    `,
  }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.verifyAdvancedProgression && !document.querySelector("#sp-play").disabled,
    null, { timeout: 90000 });
  const report = await page.evaluate(() => window.verifyAdvancedProgression());
  assert.equal(new Set(report).size, 13);
  assert.deepEqual(errors, []);
  console.log("All 13 advancements gain HP/damage, reach Job Lv 100 and persist the thirty additional talent points.");
} finally {
  await browser?.close();
  server.kill();
}
