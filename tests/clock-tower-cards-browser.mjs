import assert from "node:assert/strict";

export async function verifyClockTowerCards(page) {
  const drops=await page.evaluate(async()=>{
    const t=window.clockTest;
    t.cl();
    const g=await t.enter(undefined,0);
    const hero=t.st("clock-test");
    const mobs=[...new Set(g.script.waves.flatMap(wave=>wave.pool))];
    const bosses=g.script.bosses.map(b=>b.id);
    const killed=ids=>ids.flatMap(id=>{
      const i=g.pickups.length;
      const monster=g.spawnEnemy(id,1,false,{x:g.player.x+80,y:g.player.y});
      g.forceKill(monster);
      return g.pickups.slice(i).filter(p=>p.kind==="card").map(p=>[id,p]);
    });
    function roll(ids,easy,value,collect=false) {
      g.setDifficulty({...t.An,easy});
      window.clockCardRoll=value;
      return killed(ids).map(([id,p])=>{
        if(collect)g.collect(p,undefined,true);
        p.dead=true;
        return [id,p.ref];
      });
    }
    const easy=roll(mobs,1,.00049);
    const misses=[...roll(mobs,1,.0005),...roll(bosses,1,0),...roll(mobs,0,.001),...roll(bosses,0,.01)];
    const regular=[...roll(mobs,0,.00099,true),...roll(bosses,0,.00999,true)];
    delete window.clockCardRoll;
    const picked=g.snapshot().runCards;
    const prior=t.Pt().cards;
    t.Rw(hero,{ stage:"clock_tower",time:600,kills:g.kills,win:false,mvps:[],level:1,
      cards:picked,baseExp:0,jobExp:0,loot:[],eggs:[],killsBy:Object.fromEntries(g.killsBy) });
    const c=t.st(hero.id);
    const names={};
    for(const [mob,id] of regular) {
      if(c.cards[id] !== (prior[id]??0)+1)throw Error("Card missing from album "+id);
      const card=t.Zt[id], art=new Image();
      if(card.tier!==4||card.monster!==mob||!card.uniquePerCharacter)throw Error("Invalid card "+id);
      art.src=t.cardImage(id);
      await art.decode();
      if(art.naturalWidth!==300||art.naturalHeight!==400)throw Error("Bad art "+id);
      names[id]=t.cardName(id);
    }
    return {easy,misses,regular,picked,names};
  });
  const mobs={punk:4313,rideword:4185,clock:4299,alarm:4244,elder:4251};
  const bosses={angry_clock:4626,c_tower_manager:4229,timeholder:4625};
  assert.deepEqual(Object.fromEntries(drops.easy),mobs);
  assert.deepEqual(drops.misses,[]);
  assert.deepEqual(Object.fromEntries(drops.regular),{...mobs,...bosses});
  assert.deepEqual(drops.picked,drops.regular.map(r=>r[1]));
  assert.deepEqual(drops.names,{4313:"朽魔卡片",4185:"飛行魔書卡片",4299:"古鐘魔卡片",4244:"鐘怪卡片",
    4251:"邪靈魔導士卡片",4626:"憤怒古鐘魔卡片",4229:"鐘塔守護者卡片",4625:"時間支配者卡片"});

  const stats=await page.evaluate(async()=>{
    const t=window.clockTest, c=t.st("clock-test");
    t.cl();
    // The real socket path must consume the collected cards and reject wrong slots.
    const slots={garment:[2503,4313],head_top:[2255,4185,4229],armor:[2303,4299],
      shoes:[2404,4244],weapon:[1105,4251,4626,4625]};
    for(const [slot,[item]] of Object.entries(slots)){
      const gear={...t.Lh(item,t.ig(item,4)),quality:4,tier:4,refine:0,affixes:[]};
      c.inventory.push(gear);
      c.equipped[slot]=gear.uid;
    }
    const before=t.K5(c);
    if(!t.socketCard(c,c.equipped.weapon,0,4313))throw Error("Wrong slot accepted");
    for(const [slot,[, ...ids]] of Object.entries(slots)){
      ids.forEach((id,i)=>{
        const err=t.socketCard(c,c.equipped[slot],i,id);
        if(err)throw Error(slot+" #"+id+" "+err);
      });
    }
    t.io(c);
    const saved=t.st(c.id), after=t.K5(saved), score=t.hl(saved);
    const sameGear=structuredClone(saved);
    for (const item of sameGear.inventory) {
      item.cards=item.cards.map(id=>id===4625?null:id);
    }
    if(Math.abs(after.matk-t.K5(sameGear).matk*1.15)>1e-6)throw Error("Timeholder MATK multiplier");
    const head=saved.inventory.find(v=>v.uid===saved.equipped.head_top);
    head.cards.push(4185,4229);
    if(t.K5(saved).int!==after.int||t.hl(saved)!==score)throw Error("Duplicate cards stacked");
    // An offhand duplicate must not add MATK or GS, but takes over when
    // the main weapon's card is removed.
    const dagger=uid=>({uid,itemId:1234,tier:4,quality:3,refine:0,cards:[null]});
    const main=dagger("main"), off=dagger("off");
    const dual={...t.OI("assassin"),job:"assassin",inventory:[off,main],equipped:{weapon:"main",shield:"off"}};
    const baseScore=t.hl(dual), baseMagic=t.K5(dual).matk;
    const oneScore=baseScore+t.cardScore(4625,"assassin");
    for(const pair of [[4625,null],[4625,4625],[null,4625]]) {
      [main.cards[0],off.cards[0]]=pair;
      if(t.hl(dual)!==oneScore||Math.abs(t.K5(dual).matk-baseMagic*1.15)>1e-6)throw Error("Offhand Timeholder bonus");
    }
    for(const [, ...ids] of Object.values(slots)) {
      for (const id of ids) if (!(t.cardScore(id,"knight")>0)) throw Error("Missing card GS "+id);
    }
    const family={};
    for(const [job,advancedJob] of [["acolyte"],["priest"],["monk"],["priest","high_priest"],["monk","champion"],["wizard"]]){
      const hero={...saved,job,advancedJob,promotion:job==="acolyte"?undefined:job};
      const baseline=t.K5({...hero,equipped:{...hero.equipped,head_top:undefined}});
      const actual=t.K5(hero);
      family[advancedJob??job]=[actual.int-baseline.int,actual.armor-baseline.armor];
    }
    head.cards.splice(-2);
    return {int:after.int-before.int, vit:after.vit-before.vit, flee:after.flee-before.flee,
      cast:after.castHaste-before.castHaste, haste:after.haste-before.haste, family,
      withMatk:after.matk, withHp:after.maxHp, withoutMatk:before.matk, withoutHp:before.maxHp,
      manager:t.wn(t.Zt[4229].bonuses)};
  });
  assert.equal(stats.int,5);
  assert.equal(stats.vit,1);
  assert.ok(Math.abs(stats.flee-.03)<1e-6 && Math.abs(stats.cast-.05)<1e-6);
  assert.equal(stats.haste,0);
  assert.ok(stats.withHp>stats.withoutHp*1.05-1 && stats.withMatk>stats.withoutMatk*1.15);
  for(const [job,bonus] of Object.entries(stats.family))assert.deepEqual(bonus,job==="wizard"?[5,0]:[6,1],job);
  assert.match(stats.manager.join(" "),/詠唱速度/);

  const combat=await page.evaluate(async()=>{
    const t=window.clockTest, g=await t.enter(undefined,0);
    g.state="paused";
    g.spawnHold=true;
    const p=g.player;
    const spawn=(id,x,elite=false)=>{
      const unit=g.spawnEnemy(id,1,false,{x:p.x+x,y:p.y},elite);
      unit.hp=unit.maxHp=10000;
      return unit;
    };
    g.hitElementMult=()=>1;
    g.god=false;
    g.pickShieldUntil=0;
    Object.assign(g.stats,{maxHp:1000,flee:0,armor:0,damageReduction:0,def:0});
    const boss=spawn("timeholder",0);
    function receive(damage,pure=false){
      g.hp=1000;
      g.hurtPlayer(damage,boss,pure);
      return 1000-g.hp;
    }
    const incoming=[receive(199),receive(300,true)];
    g.bastion={hp:150,absorbed:0,dome:{hit(){}}};
    incoming.push(receive(300));
    g.bastion=null;
    incoming.push(receive(300),receive(300));
    g.time+=8;
    incoming.push(receive(200));
    g.stats.flee=1;
    incoming.push(receive(400));
    const sprint=g.punkUntil;
    g.time+=.25;
    receive(300);
    if(sprint!==g.punkUntil)throw Error("Punk refreshed during cooldown");
    g.stats.flee=0;
    const hit=(enemy,src,extra={})=>{
      const hp=enemy.hp;
      g.damageEnemy(enemy,100,{src,final:true,bossTaken:true,...extra});
      return hp-enemy.hp;
    };
    const damage=[hit(boss,"atk_sword"),hit(boss,"firebolt")];
    if(g.timeholderReadyAt)throw Error("No targets should not consume the cooldown");
    const mini=spawn("angry_clock",95);
    const mob=spawn("punk",20), elite=spawn("alarm",160,true), outside=spawn("rideword",161);
    damage.push(hit(mob,"atk_sword"),hit(elite,"atk_bow"),hit(mini,"bash"));
    if(g.timeholderReadyAt)throw Error("Physical attack triggered Timeholder");
    hit(mob,"firebolt",{reflect:true});
    hit(mob,"fire_wall");
    if(g.timeholderReadyAt)throw Error("Reflected attack triggered Timeholder");
    damage.push(hit(boss,"firebolt"),hit(mini,"firebolt"),hit(mob,"firebolt"));
    if(!elite.stopped(g.time)||!mob.stopped(g.time)||boss.stopped(g.time)||mini.stopped(g.time)||
      outside.stopped(g.time)||p.sprite.timeStopped)throw Error("Wrong Timeholder targets");
    const x=mob.x, y=mob.y, frame=mob.sprite.time;
    g.time+=.5;
    g.updateEnemies(.05,50);
    if(mob.x!==x||mob.y!==y||mob.sprite.time!==frame||!mob.view.timeStopped)throw Error("Moving during Timeholder");
    g.renderWorld();
    if(![...g.world3d.stoneBatches.values()].some(batch=>batch.count>0))throw Error("Missing stone visuals");
    const timers=g.snapshot().clockCardTimers;
    g.time+=1;
    g.updateEnemies(.05,50);
    if(mob.stopped(g.time)||mob.view.timeStopped)throw Error("Timeholder did not expire");
    const save=JSON.parse(JSON.stringify(g.snapshot()));
    t.cl();
    const next=await t.enter(save,0);
    next.state="paused";
    const restored=next.snapshot().clockCardTimers;
    next.spawnHold=true;
    next.keys.add("d");
    const stride=()=>{
      const {x,y}=next.player;
      next.state="playing";
      next.tick(1/60);
      next.state="paused";
      return Math.hypot(next.player.x-x,next.player.y-y);
    };
    const fast=stride();
    next.time+=.3;
    const speed=fast/stride();
    return {damage,incoming,timers,restored,speed};
  });
  assert.deepEqual(combat.incoming,[199,300,150,180,300,120,0]);
  assert.deepEqual(combat.damage,[100,115,115,115,100,115,115,100]);
  assert.equal(combat.timers.timeholderReadyAt,9.5);
  assert.equal(combat.timers.punkUntil,1.25);
  assert.equal(combat.restored.clockReadyAt,6.25);
  assert.equal(combat.restored.timeholderReadyAt,8.5);
  assert.equal(combat.restored.punkReadyAt,4.25);
  assert.ok(Math.abs(combat.speed-1.2)<1e-6);
  return {names:drops.names,stats,combat};
}
