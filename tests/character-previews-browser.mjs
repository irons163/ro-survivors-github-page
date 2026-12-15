import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const game = new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url);

// Use the original character compositor as a reference. Exercise indexed
// sprites, different palette rows, mounts, optional gear and a cart.
export async function verifyCharacterPreviews(browser,url) {
  const context=await browser.newContext({serviceWorkers:"block",locale:"zh-TW"});
  try {
    const page=await context.newPage();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("https://**",route=>route.abort());
    const main=await readFile(new URL("build/main-B5fPZH1M.js",game),"utf8");
    await page.route("**/build/main-B5fPZH1M.js",route=>route.fulfill({contentType:"text/javascript",body:main+`
      window.compareCharacterFrames=async()=>{
        const {idle,motion}=re.entryMedia.selection;
        const canvas=document.createElement("canvas");
        canvas.width=canvas.height=256;
        const ctx=canvas.getContext("2d");
        function draw(parts,action,frame){
          ctx.clearRect(0,0,256,256);
          Ui(ctx,parts,action,0,frame,128,180);
          return canvas.toDataURL();
        }
        let checked=0;
        for (const [job,gender,cloth,gear] of [
          ["ninja","m",2,{weapon:1202,headTop:2220}],
          ["gunslinger","f",0,{}],
          ["knight_peco","f",1,{weapon:1101,shield:2101}],
          ["assassin","m",3,{weapon:1202,offhand:1202}],
          ["merchant","m",22,{cart:2}],
          ["wizard","m",2,{weapon:1601,headTop:2220}],
        ]) {
          const look={gender,hair:4,hairColor:3,cloth,advancedOutfit:job==="wizard"};
          const still=await Ta(job,look,{cart:gear.cart,headTop:gear.headTop},idle);
          const moving=await Ta(job,look,gear,motion);
          const full=await Ta(job,look,gear);
          const action=full.weapon||full.shield?"ready":"walk";
          for(const name of ["idle",action]){
            const count=name==="idle"?1:full.body.action(name).dirs[0].length;
            for(let i=0;i<count;i++){
              if(draw(full,name,i)!==draw(name==="idle"?still:moving,name,i)){
                throw Error("Character preview mismatch: "+job+" "+name+" "+i);
              }
              checked++;
            }
          }
        }
        return checked;
      };`}));
    await page.goto(url);
    await page.waitForFunction(()=>window.compareCharacterFrames&&!document.querySelector("#sp-play").disabled);
    const frames=await page.evaluate(()=>window.compareCharacterFrames());
    assert.ok(frames>30);
    assert.deepEqual(errors,[]);
    console.log("Character selection:",frames,"frames match the original compositor pixel for pixel.");
  } finally { await context.close(); }
}
