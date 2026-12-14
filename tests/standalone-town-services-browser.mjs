import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {townRealtimeFixture} from './fixtures/town-realtime.mjs';
import {TOWN_ARRIVAL,TOWN_PLAZA_LAYOUT} from '../ro-survivors-frontend-2026-12-02/standalone-town-services.js';

// Walk to each central-plaza service NPC repeated at the south gate, open its
// usual panel, close it, and come back to the same online south gate.
const root=new URL('../',import.meta.url),results=new URL('../test-results/town-services/',import.meta.url);await mkdir(results,{recursive:true});
const bus=await townRealtimeFixture();
const server=spawn('python3',['serve_local.py','--no-browser','--port','0'],{cwd:fileURLToPath(root)});
const url=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Server startup timeout')),10000);server.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});server.once('error',reject);});
const main=await readFile(new URL('../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js',import.meta.url),'utf8');
const town=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-town-config.json',import.meta.url),'utf8'));town.room+='-services-'+crypto.randomUUID().slice(0,8);town.chatRelay.enabled=false;
const hook=`
const servicesOriginalGearscore=hl;hl=character=>character.id===window.__servicesCharacter?100000:servicesOriginalGearscore(character);
window.__servicesTest={lobby:()=>ce,world:()=>W,
  seedSmith(){
    const stash=Pt();
    for(const [uid,itemId,refine] of [['first',1105,0],['second',1105,0],['risky',2303,4]]){
      stash.inventory.push({...Lh(itemId,1),uid,quality:4,tier:3,ilvl:40,refine,affixes:[]});
    }
    stash.materials[Ut.phracon]=2;
    stash.materials[Ut.emveretarcon]=1;
    Yo(stash);
  },
  smithSave(){
    const {inventory,materials}=Pt();
    return [inventory.find(item=>item.uid==='second').refine,inventory.some(item=>item.uid==='risky'),
      materials[Ut.phracon]??0,materials[Ut.emveretarcon]??0];
  },
  smithGamepadRows:()=>xT(document.getElementById('smith-list')).map(row=>row.dataset.uid),
  freeze(){W.god=true;W.spawn=()=>{};for(const weapon of W.weapons)weapon.timer=99999;},
  end(win){if(W.story){W.story.destroy();W.story=null;}W.events.onGameOver(win);},
  make(name){const c={...OI('swordsman'),id:crypto.randomUUID(),name,slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};io(c);window.__servicesCharacter=c.id;window.dispatchEvent(new Event('ro-local-save-imported'));},
  // Stand a few cells from the NPC, on the plaza side, so its name is on screen.
  // The plaza centre: on the gate path, level with the outer stylist/jeweler pair.
  // Stand at an arrival point: fx, fy from -0.5 to 0.5 across the arrival spread.
  arrive(fx,fy,arrival,eventY){const event=ce.npcs.find(value=>value.id==='event');ce.player.x=event.x+fx*arrival.spreadX*32;ce.player.y=event.y+(arrival.y-eventY+fy*arrival.spreadY)*32;ce.movePath=null;},
  middle(){const find=id=>ce.npcs.find(value=>value.id===id);return{x:(find('chronicle').x+find('captain').x)/2,y:find('stylist').y};},
  near(id){const npc=ce.npcs.find(value=>value.id===id),middle=this.middle().x;ce.player.x=npc.x+Math.sign(middle-npc.x)*96;ce.player.y=npc.y+64;ce.movePath=null;},
  npcs:()=>ce.npcs.map(npc=>({id:npc.id,x:npc.x,y:npc.y,label:npc.label.textContent}))
};`;
// The overlay each NPC opens and the control that closes it again.
const PANELS={
  vendor:['#shop','#shop-close'],armory:['#npc-dialog','#npc-options button:last-child'],smith:['#smith','#smith-close'],
  jeweler:['#jeweler','#jw-close'],chronicle:['#chronicle','#chr-close'],petkeeper:['#petkeeper','#pk-close'],
  presets:['#presets','#ps-close'],stylist:['#stylist','#st-close'],librarian:['#wiki','#wk-close'],
  festival:['#festival','#festival-close'],event:['#special-dungeons','#sd-close'],
};
// The battle NPCs start their stage from here and their settlement comes back here.
const BATTLES={festival:['#festival','#festival-play'],event:['#special-dungeons','#sd-go']};
async function verifySmith(page){
  const rows=page.locator('#smith-list .cand'),go=page.locator('#smith-go');
  const save=()=>page.evaluate(()=>window.__servicesTest.smithSave());
  const order=()=>rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.uid).filter(uid=>uid!=='risky'));
  assert.deepEqual(await order(),['first','second']);
  assert.deepEqual(await page.evaluate(()=>window.__servicesTest.smithGamepadRows()),await rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.uid)));
  // Check node identity instead of wall time, which varies by test machine.
  const untouched=await page.locator('#smith-list [data-uid="first"]').elementHandle();
  await page.locator('#smith-list [data-uid="second"] .cand-info b').click();
  assert.ok(await untouched.evaluate(node=>node.isConnected),'selecting a piece keeps the list');
  await go.click();
  assert.ok(await untouched.evaluate(node=>node.isConnected),'refining keeps unrelated rows');
  assert.deepEqual(await order(),['second','first'],'higher GS moves the piece above its former tie');
  assert.match(await page.locator('#smith-list .sel .cand-info b').textContent(),/^\+1 /);
  assert.equal(await page.locator('#smith-list .sel .gs b').textContent(),await page.locator('#smith-detail .gs b').textContent());
  assert.deepEqual(await save(),[1,true,1,1]);
  await page.locator('#smith-filters [data-f="armor"] small').click();
  await go.click(); // The selected weapon is still in the detail panel.
  assert.deepEqual(await save(),[2,true,0,1]);
  assert.ok(await go.isDisabled());
  await page.locator('#smith-list [data-uid="risky"]').click();
  await go.click();
  assert.deepEqual(await save(),[2,true,0,1],'confirmation must precede spending ore');
  await page.locator('#npc-options button.primary').evaluate(button=>{
    const random=Math.random;
    try{Math.random=()=>0.999;button.click();}finally{Math.random=random;}
  });
  assert.deepEqual(await save(),[2,false,0,0]);
  assert.ok(await page.locator('#smith-detail .ref-result.fail').isVisible());
  assert.ok(await page.locator('#smith-filters [data-f="armor"]').isDisabled());
  assert.ok(await page.locator('#smith-list .empty-note').isVisible());
  await page.locator('#smith-filters [data-f="all"]').click();
  assert.equal(await rows.count(),2);
  assert.match(await rows.first().locator('.cand-info b').textContent(),/^\+2 /);
}
const report={errors:[],opened:[]};let browser;
try{
  const chrome=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:['--enable-unsafe-swiftshader','--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});await context.grantPermissions(['local-network-access']);
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
  page.on('console',message=>{if(message.type()==='warning'&&message.text().includes('Sprite no extraído'))report.errors.push(message.text());});
  await page.route('**/build/main-B5fPZH1M.js',route=>route.fulfill({contentType:'text/javascript',body:main+hook}));
  await page.route('**/vendor/supabase-client.js',route=>route.fulfill({contentType:'text/javascript',body:bus.vendorSource}));
  await page.route('**/standalone-town-config.json',route=>route.fulfill({json:town}));
  await page.route(url,async route=>{const response=await route.fetch(),headers={...response.headers()};headers['content-security-policy']=headers['content-security-policy'].replace("connect-src 'self'",`connect-src 'self' ${bus.address}`);await route.fulfill({response,headers});});
  await page.goto(url);await page.waitForFunction(()=>window.__servicesTest&&!document.querySelector('#sp-play').disabled,null,{timeout:120000});
  await page.locator('#sp-play').click();await page.locator('#charselect:not(.hidden)').waitFor();await page.evaluate(()=>window.__servicesTest.make('南門服務測試'));await page.locator('#btn-town').click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});await page.locator('#loading').waitFor({state:'hidden'});
  await page.locator('[data-town-service]').first().waitFor();
  // What players see from the corners of the arrival spread: no talk prompt,
  // every name on screen and clear of the top-centre buttons.
  for(const [name,fx,fy]of [['north-west',-0.5,-0.5],['south-east',0.5,0.5]]){
    await page.evaluate(([fx,fy,arrival,eventY])=>window.__servicesTest.arrive(fx,fy,arrival,eventY),[fx,fy,TOWN_ARRIVAL,TOWN_PLAZA_LAYOUT.event.y]);await page.waitForTimeout(400);
    report[`prompt-${name}`]=await page.evaluate(()=>!!window.__servicesTest.lobby().near);
    assert.equal(report[`prompt-${name}`],false,`no talk prompt at the ${name} arrival corner`);
    await page.screenshot({path:fileURLToPath(new URL(`arrival-${name}.png`,results)),animations:'disabled'});
  }
  await page.evaluate(([arrival,eventY])=>window.__servicesTest.arrive(0,0,arrival,eventY),[TOWN_ARRIVAL,TOWN_PLAZA_LAYOUT.event.y]);await page.waitForTimeout(300);
  report.npcs=await page.evaluate(()=>window.__servicesTest.npcs());
  assert.deepEqual(report.npcs.map(npc=>npc.id).sort(),['armory','captain','chronicle','event','festival','jeweler','librarian','petkeeper','presets','smith','stylist','vendor']);
  // East and west arcs mirror each other across the gate path.
  const at=Object.fromEntries(report.npcs.map(npc=>[npc.id,npc])),axis=(at.chronicle.x+at.captain.x)/2;
  for(const [west,east]of [['chronicle','captain'],['petkeeper','smith'],['stylist','jeweler'],['presets','vendor'],['librarian','armory']]){
    assert.ok(Math.abs((axis-at[west].x)-(at[east].x-axis))<1&&Math.abs(at[west].y-at[east].y)<1,`${west} mirrors ${east}`);
  }
  assert.equal(await page.locator('#south-gate-town').getAttribute('data-players'),'1','NPCs are scenery, not players');
  await page.screenshot({path:fileURLToPath(new URL('south-gate-services.png',results)),animations:'disabled'});
  for(const [id,[panel,close]]of Object.entries(PANELS)){
    if(id==='smith')await page.evaluate(()=>window.__servicesTest.seedSmith());
    await page.evaluate(id=>window.__servicesTest.near(id),id);await page.waitForTimeout(150);
    await page.locator(`[data-town-service="${id}"]`).click();
    await page.locator(`${panel}:not(.hidden)`).waitFor({timeout:20000});
    if(id==='armory')assert.ok((await page.locator('#npc-dialog .ro-title').textContent()).length>0);
    if(id==='smith')await verifySmith(page);
    await page.screenshot({path:fileURLToPath(new URL(`panel-${id}.png`,results)),animations:'disabled'});
    await page.locator(close).click();await page.locator(panel).waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>!!document.querySelector('#south-gate-town[data-connection="online"]')),true,`${id} keeps the south gate open`);
    report.opened.push(id);
  }
  for(const [id,[panel,go]]of Object.entries(BATTLES)){
    await page.evaluate(id=>window.__servicesTest.near(id),id);await page.waitForTimeout(150);
    await page.locator(`[data-town-service="${id}"]`).click();await page.locator(`${panel}:not(.hidden)`).waitFor({timeout:20000});
    await page.locator(go).click();
    // Louyang asks for a difficulty first; the arena starts straight away.
    const started=page.waitForFunction(()=>window.__servicesTest.world()?.southGateReturn,null,{timeout:60000});
    const dialog=page.locator('#npc-dialog:not(.hidden) #npc-options button.primary');
    await Promise.race([started,dialog.waitFor({timeout:60000}).then(()=>dialog.click())]);
    await started;report[`${id}Stage`]=await page.evaluate(()=>window.__servicesTest.world().stage?.id??window.__servicesTest.world().stageId??null);
    await page.evaluate(()=>window.__servicesTest.freeze());await page.evaluate(()=>window.__servicesTest.end(false));
    await page.locator('#gameover:not(.hidden)').waitFor();assert.equal(await page.locator('#btn-restart').textContent(),'返回南門');
    await page.locator('#btn-restart').click();
    await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});await page.locator('#loading').waitFor({state:'hidden'});
    await page.locator(`[data-town-service="${id}"]`).waitFor();report[`${id}Return`]=true;
  }
  // Keyboard: focus a name and press Enter to walk over and talk.
  await page.evaluate(()=>window.__servicesTest.near('librarian'));await page.waitForTimeout(150);
  await page.locator('[data-town-service="librarian"]').focus();await page.keyboard.press('Enter');await page.locator('#wiki:not(.hidden)').waitFor({timeout:20000});await page.locator('#wk-close').click();
  report.keyboard=true;
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
  await page.screenshot({path:fileURLToPath(new URL('south-gate-services-mobile.png',results)),animations:'disabled'});
  await page.locator('#town-exit').click();await page.waitForFunction(()=>!document.querySelector('#south-gate-town'));
  assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){report.ok=false;report.error=error.stack;console.error(error);for(const [index,context]of (browser?.contexts()??[]).entries())for(const page of context.pages())await page.screenshot({path:fileURLToPath(new URL(`failure-${index}.png`,results))}).catch(()=>{});process.exitCode=1;}
finally{
  let timer;const closed=await Promise.race([Promise.resolve(browser?.close()).then(()=>true,()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),10000);})]);clearTimeout(timer);
  if(!closed)report.cleanupWarning='Browser transport teardown timed out after completed assertions';
  server.kill('SIGKILL');await bus.close();await writeFile(new URL('report.json',results),JSON.stringify(report,null,2));
}
process.stdout.write(JSON.stringify(report,null,2)+'\n',()=>process.exit(process.exitCode??0));
