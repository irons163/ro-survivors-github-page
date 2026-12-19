// The native engine reports movement and hits, as in cooperative battles.
// Only this ledger resolves HP, eliminations, ownership and the winner.
import {existsSync,readFileSync,writeFileSync,renameSync} from "node:fs";
import {validGuildPixels} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-emblem.js";
import {createHash,randomInt} from "node:crypto";
import {CENTER,HOUR,WAR_RESTART_MS,CELL,HALL,WAR_MAP,WAR_PROTOCOL,WAR_MONSTERS,WAR_WEAPONS,warAppearance,warBuild,warStats,
  freshBuild,gearOptions,skillFits,equipWeapon,warSkillSelection,warXpNext,guaranteedChests,chestLimit}
  from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import {PARTY_LIMIT,validatePartyProfile} from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

import {validDuelCast} from "../ro-survivors-frontend-2026-12-02/standalone-duel-protocol.js";
import {defaults,validRules,currentSlot,nextSlot,castleAt,durationFor,openCommands} from "./guild-war-settings.mjs";
import {createGuildWarHistory} from "./guild-war-history.mjs";

// Same mask as the native map. The server never accepts a location in the
// disconnected city portion of the castle story or inside an obstacle.
const mapRoot=new URL("../ro-survivors-frontend-2026-12-02/assets/maps/"+WAR_MAP+"/",import.meta.url);
const walk=readFileSync(new URL("walk.bin",mapRoot));
const walkWidth=344;
export function allowedPoint(x,y) {
  return x>=HALL.x0 && x<=HALL.x1 && y>=HALL.y0 && y<=HALL.y1 &&
    walk[Math.floor(y/CELL)*walkWidth+Math.floor(x/CELL)]===1;
}
function moved(unit,x,y,limit) {
  if(!Number.isFinite(x)||!Number.isFinite(y)||!allowedPoint(x,y))return false;
  const d=Math.hypot(x-unit.x,y-unit.y);
  if(d>limit)return false;
  for(let f=8;f<d;f+=8){
    if(!allowedPoint(unit.x+(x-unit.x)*f/d,unit.y+(y-unit.y)*f/d))return false;
  }
  unit.x=x;unit.y=y;
  return true;
}
// In the south wings the foreground roof starts hiding players at row 78.
// Row 76 keeps the whole party and their HP bars visible in both corners.
const corners=[[53,18],[86,18],[53,76],[86,76]];
const gates=[[70,32],[70,63],[55,35],[85,35],[64,37],[76,37]].map(([x,y])=>({x:(x+.5)*CELL,y:(y+.5)*CELL}));
const kinds=Object.keys(WAR_MONSTERS);
// A previous deployment allowed unlearned skills. Keep the seat, point
// allocation and HP ratio. Only replace slots invalidated by the new rules.
function migrateSeat(p){
  const {job,gender}=p.look, old=p.build, next=freshBuild(job);
  next.skills=old.skills;
  next.talents=old.talents??{};
  next.spec=old.spec??null;
  next.cards=old.cards;
  const weapons=gearOptions(job,"weapon",gender);
  const preferred=[old.gear.weapon,next.gear.weapon,...weapons].find(w=>
    weapons.includes(w)&&next.skills.every(id=>skillFits(id,w)));
  equipWeapon(next,preferred);
  for(const k of Object.keys(next.gear)){
    if(k!=="weapon"&&gearOptions(job,k,gender).includes(old.gear[k]))next.gear[k]=old.gear[k];
  }
  next.skills=warSkillSelection(job,next,gender).chosen;
  p.build=warBuild(job,next,gender);
  if(!p.build)throw Error("Invalid guild war seat");
  p.stats=warStats(job,p.build);
  p.hp=p.hp/p.mhp*p.stats.mhp;
  p.mhp=p.stats.mhp;
}
function pose(a){
  const row=[a.id,a.x,a.y,Math.ceil(a.hp),a.face,a.respawn||0,a.life||0,a.attack||0,a.ready?1:0];
  if(a.respawn)row.push(a.deaths,a.respawnMs);
  return row;
}
const MAX_HIT=3000;
// Mirror the account service's award rates for display. Neither a ranking
// score nor a guild's spendable balance is an input to this calculation.
const meritRules=Object.freeze({capture:5,kill:1,winner:100});
function warMerit(captures,kills,won){
  return captures*meritRules.capture+kills*meritRules.kill+(won?meritRules.winner:0);
}

function captureFields(captures, openingOwner, holdBonus) {
  return {captures, openingOwner, score:captures+(holdBonus??0),
    ...(holdBonus===undefined?{}:{holdBonus})};
}

// Supply a holder only at the cutoff. The bonus belongs to the settled
// standings, never the live ledger, capture sequence or next opening count.
export function standings(rows,original,finalHolder,hold=defaults.hold) {
  return rows.map(row=>{
    const bonus=finalHolder===undefined ? undefined : row.id===finalHolder ? hold : 0;
    return {...row,...captureFields(row.captures,row.id===original,bonus)};
  }).sort((a,b)=>b.score-a.score || Number(b.openingOwner)-Number(a.openingOwner) ||
    b.kills-a.kills || a.reached-b.reached);
}

export function newRound(now,owner=null,previous=null,rules=defaults,start=Math.floor(now/HOUR)*HOUR) {
  // The opening credit is not a strike: the first real break still uses epoch 0.
  const rows=owner?[{...identity(owner),captures:rules.opening,kills:0,reached:0}]:[];
  return {start,end:start+rules.duration*60000,owner,holder:owner?.id??null,hp:rules.hp,sequence:0,restartAt:0,metalProtectedUntil:0,metalRegenAt:0,rows,previous,
    level:1,exp:0};
}

function migrateCaptureCounts(round) {
  // v1 saved the active round as raw breaks. Its previous result, however,
  // was already ranked and marks that round's original owner with bonus.
  const incumbent=round.rows.find(row=>row.id===round.owner?.id);
  if(incumbent)incumbent.captures++;
  if(round.previous){
    round.previous.rows=round.previous.rows.map(({bonus,score,...row})=>{
      return {...row,...captureFields(score ?? row.captures + Number(bonus===1),bonus===1)};
    });
  }
}

export function creditCapture(round,row,at,rules=defaults) {
  if (round.holder===row.id || at<round.metalProtectedUntil) return false;
  row.captures++;
  row.reached=++round.sequence;
  round.holder=row.id;
  // The holder changes immediately, but combat continues until restartAt.
  round.hp=0;
  round.metalRegenAt=0;
  round.restartAt=at+WAR_RESTART_MS;
  round.metalProtectedUntil=round.restartAt+rules.protection*1000;
  return true;
}

const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const living=p=>p.hp>0;
const crest=({emblem,pixels})=>({emblem,...(validGuildPixels(pixels)?{pixels}:{})});
const identity=g=>({id:g.id,name:g.name,...crest(g)});
// Explicit public allowlist. A scheduled shutdown has no playable hours.
function timetable({enabled,schedule,duration,startMinute,interval,days,rightMinute,rightDuration}){
  if(!enabled)return {enabled:false};
  const base={enabled,schedule,duration};
  if(schedule==="manual")return base;
  if(schedule==="repeat")return {...base,startMinute,interval};
  if(schedule==="weekly")return {...base,days,startMinute};
  return {...base,days,startMinute,rightMinute,rightDuration};
}
export function createGuildWar({now=Date.now,random=Math.random,file=null,owner=null,log=()=>{},initial=defaults,reportProgress}={}) {
  if(!validRules(initial))throw Error("Invalid initial siege rules");
  let rules={...initial},cursor=0,activeId=0,queue=[],cancelledStart=null;
  let castles=null,played={};
  let round=newRound(now(),owner,null,rules),last=now(),lastSave=last,dirty=false,failed=false;
  let seats=new Map(),serial=0,revision=0,events=[],mobSerial=0,nextSpawn=0;
  const players=new Map(),monsters=new Map(),pending=new Map(),budgets=new Map();
  // Keep the latest unsent totals per guild and battle in the private journal.
  // A later kill can replace an in-flight report without losing the new count.
  const progress=new Map();
  let sending=false;
  const reportKey=row=>row.start+":"+row.guild;
  const breaks=row=>row.captures-(row.id===round.owner?.id?rules.opening:0);
  function queueProgress(row,won){
    if(!reportProgress)return;
    const report={guild:row.id,start:round.start,kills:row.kills,captures:breaks(row)};
    if(won!==undefined){
      report.settled=true;
      report.winner=won;
    }
    progress.set(reportKey(report),report);
  }
  async function flushProgress(){
    if(!reportProgress||sending||failed||!progress.size)return;
    sending=true;
    try{
      for(const [key,report] of [...progress].slice(0,20)){
        try{
          await reportProgress(report);
          if(progress.get(key)===report){progress.delete(key);dirty=true;}
        }catch{
          // Retry at the back so one bad report cannot block other guilds.
          if(progress.get(key)===report){progress.delete(key);progress.set(key,report);}
          log("Guild war progress report failed. Retrying from the journal.");
          break;
        }
      }
    }finally{sending=false;}
  }
  let host=null,nextReceipt=0;
  const eligible=p=>p?.ready&&!p.offline&&living(p)&&now()-p.lastPacket<=2200;
  const resuming=file&&existsSync(file);
  if(resuming){
    // Fail closed rather than silently replacing a corrupt impact ledger.
    const saved=JSON.parse(readFileSync(file,"utf8"));
    // Pre-v3 journals used 18,000 HP and did not store the maximum. Preserve
    // the fraction left in the active siege, even across repeated restarts.
    const savedMax=saved.v===3?saved.maxMetal:18000;
    if(saved.control){
      const c=saved.control;
      if(!validRules(c.rules)||!Number.isSafeInteger(c.cursor)||c.cursor<0||!Number.isSafeInteger(c.activeId)||
        !Array.isArray(c.queue)||!c.queue.every(q=>validRules(q.rules)&&Number.isSafeInteger(q.id)&&
          (q.mode==="next"||q.mode==="at"&&Number.isSafeInteger(q.due))))throw Error("Invalid saved siege settings");
      ({rules,cursor,activeId,queue,cancelledStart}=c);
    }
    if(![1,2,3].includes(saved.v)||!Array.isArray(saved.round?.rows)||!Number.isSafeInteger(saved.round.start)||!Number.isSafeInteger(saved.round.end)||
       (saved.control ? (saved.round.idle ? saved.round.end!==0 : saved.round.end<=saved.round.start||saved.round.end>saved.round.start+24*HOUR)
        : saved.round.end!==saved.round.start+HOUR)||
       !Number.isSafeInteger(savedMax)||savedMax<=0||!Number.isFinite(saved.round.hp))throw Error("Invalid guild war journal");
    round=saved.round;
    if(saved.castles){
      castles=saved.castles;
      played=saved.played??{};
      for(const side of ["left","right"]){
        const g=castles[side];
        if((g!==null&&(!g?.id||typeof g.name!=="string"||!Number.isInteger(g.emblem)))||
           (played[side]!=null&&!Number.isSafeInteger(played[side])))throw Error("Invalid castle ledger");
      }
    }
    if(round.castle && (!["left","right"].includes(round.castle)||!castles||!Number.isSafeInteger(round.battleDay)||
       round.owner?.id!==castles[round.castle]?.id))throw Error("Invalid active castle");
    for(const report of saved.progress??[])progress.set(reportKey(report),report);
    round.restartAt??=0;
    round.metalProtectedUntil??=0;
    round.metalRegenAt??=0;
    if(!Number.isSafeInteger(round.metalRegenAt)||round.metalRegenAt<0)throw Error("Invalid metal regeneration time");
    // Older v3 journals can contain a ten-second victory countdown.
    const validHealth=round.restartAt
      ? round.hp===0&&round.restartAt>round.start&&round.restartAt<=round.end+10000&&
        round.metalProtectedUntil>=round.restartAt&&round.metalProtectedUntil<=round.restartAt+600000&&round.rows.some(r=>r.id===round.holder)
      : round.hp>0&&round.hp<=savedMax;
    if(!Number.isSafeInteger(round.restartAt)||!validHealth)throw Error("Invalid guild war journal");
    round.level??=1;
    round.exp??=0;
    mobSerial=saved.mobSerial??0;
    if(!Number.isSafeInteger(round.metalProtectedUntil)||!Number.isSafeInteger(round.level)||round.level<1||!Number.isSafeInteger(round.exp)||
       round.exp<0||round.exp>=warXpNext(round.level)||!Number.isSafeInteger(mobSerial)||mobSerial<0)
      throw Error("Invalid guild war progress");
    if(savedMax!==rules.hp){
      round.hp=round.hp/savedMax*rules.hp;
      dirty=true;
    }
    // Old journals contain HP but no timestamp for the last hit.
    if(rules.regenPercent && round.hp>0&&round.hp<rules.hp&&!round.metalRegenAt){
      round.metalRegenAt=last+(rules.regenDelay+rules.regenInterval)*1000;
      dirty=true;
    }
    if(saved.v===1){
      migrateCaptureCounts(round);
      dirty=true;
    }
    seats=new Map(saved.seats);
    serial=saved.serial;
    for(const p of seats.values()){
      // Earlier journals only recorded the active seven-second countdown.
      p.deaths??=p.respawn?1:0;
      if(!Number.isSafeInteger(p.deaths)||p.deaths<0)throw Error("Invalid guild war death count");
      if(!warBuild(p.look.job,p.build,p.look.gender)){
        migrateSeat(p);
        dirty=true;
      }
      p.ready=false;
      if(!p.waiting&&!allowedPoint(p.x,p.y))assignSpawnPoint(p);
    }
  }
  const history=createGuildWarHistory(file);
  const commands=openCommands(file);
  let archivedStart;
  // Publish the journal first. A crash between the two writes is repaired
  // on startup using the exact settled result, never a re-ranked replay.
  function archivePrevious() {
    if(round.previous && archivedStart!==round.previous.start){
      history.archive(round.previous);
      archivedStart=round.previous.start;
    }
  }
  try { archivePrevious(); } catch(error) { history.close(); throw error; }
  function save() {
    if(file) {
      const body=JSON.stringify({v:3,maxMetal:rules.hp,control:{rules,cursor,activeId,queue,cancelledStart},round,seats:[...seats],serial,mobSerial,
        ...(castles?{castles,played}:{}),...(progress.size?{progress:[...progress.values()]}:{})});
      writeFileSync(file+".tmp",body,{mode:0o600,flush:true});
      renameSync(file+".tmp",file);
    }
    archivePrevious();
    lastSave=now();
    dirty=failed=false;
  }
  function persist(){
    try{save();}catch(error){
      if(!failed)log("Guild war paused: "+error.message);
      failed=true;
    }
  }
  function record(kind,detail){
    // Monster kill credit now drives private progression, even on busy frames.
    if(events.length>=256&&!["capture","kill","revive","slain"].includes(kind))return;
    events.push({kind,...detail});
  }
  function rank(){
    const rows=standings(round.rows,round.owner?.id);
    if(reportProgress)for(const row of rows)row.merit=warMerit(breaks(row),row.kills,false);
    return rows;
  }
  // Publish at the scoring boundary. A status read can roll the round over
  // before the next socket tick, even with no fighters left in the room.
  const town = new Set();
  function subscribe(listener) {
    town.add(listener);
    return () => town.delete(listener);
  }
  function announce(kind, match, row) {
    if (failed || !town.size) return;
    const notice = {kind, start:match.start, sequence:match.sequence, guild:row?.name ?? null,
      ...(match.castle?{castle:match.castle}:{})};
    if (row) Object.assign(notice, {
      ...crest(row), kills:row.kills, ...captureFields(row.captures,row.id===match.owner?.id,row.holdBonus),
    });
    if(kind==="result" && row?.winnerMerit)notice.winnerMerit=row.winnerMerit;
    if(kind==="result" && match.holder && match.holder!==row?.id){
      const defender=match.rows.find(r=>r.id===match.holder);
      if(defender)notice.defender={name:defender.name,holdBonus:defender.holdBonus};
    }
    for (const send of town) send(notice);
  }
  function regenerateMetal(at){
    const next=round.metalRegenAt;
    if(!rules.regenPercent||!next||at<next||round.restartAt||at<round.metalProtectedUntil)return;
    // Advance from the scheduled time so late frames and restarts neither
    // skip a heal nor shift the next one.
    const ticks=1+Math.floor((at-next)/(rules.regenInterval*1000));
    round.hp=Math.min(rules.hp,round.hp+ticks*rules.hp*rules.regenPercent/100);
    round.metalRegenAt=round.hp===rules.hp?0:next+ticks*(rules.regenInterval*1000);
    dirty=true;
  }
  const battleEnded=at=>round.idle||at>=round.end||round.restartAt>0&&at>=round.restartAt;
  function clearBattle(at){
    players.clear();monsters.clear();seats.clear();events=[];pending.clear();budgets.clear();host=null;
    revision++;serial=0;mobSerial=0;nextSpawn=0;last=at;
  }
  // Keep the crest and opening credit attached to the flag even after a time
  // edit. A completed slot cannot be replayed later on the same Taipei day.
  const battleDay=at=>Math.floor((at+8*HOUR)/(24*HOUR));
  const alreadyPlayed=(slot,settings=rules,completed=played)=>slot!=null && settings.schedule==="dual" &&
    completed[castleAt(settings,slot)]===battleDay(slot);
  function nextOpening(at,settings=rules,completed=played){
    let slot=nextSlot(settings,at);
    while(alreadyPlayed(slot,settings,completed))slot=nextSlot(settings,slot+1);
    return slot;
  }
  function revisedEnd(old,settings,at,end){
    const duration=durationFor(settings,round.castle);
    if((settings.schedule==="dual")!==!!round.castle || durationFor(old,round.castle)===duration)return end;
    return Math.max(at,round.start+duration*60000);
  }
  function begin(at,owner,previous,{manual=false,earliest=at,midSlot=false}={}){
    if(rules.schedule==="dual"&&!castles){
      castles={left:owner&&identity(owner),right:owner&&identity(owner)};
    }
    const slot=manual?at:currentSlot(rules,at);
    const open=rules.enabled && slot!==null && !alreadyPlayed(slot) && (midSlot || slot>=earliest);
    const start=open ? Math.max(slot,earliest) : 0;
    const castle=open?castleAt(rules,slot):null;
    round=newRound(start,castle?castles[castle]:owner,previous,rules,start);
    if(castle){round.castle=castle;round.battleDay=battleDay(slot);}
    if(!open){
      round.idle=true;round.end=0;round.rows=[];
      round.nextStart=nextOpening(Math.max(at,earliest));
    }else round.end=slot+durationFor(rules,castle)*60000;
    clearBattle(at);
  }
  function applyRules(job,at){
    const old=rules;
    rules=job.rules;activeId=job.id;revision++;
    if(!rules.enabled){
      if(!round.idle){
        cancelledStart=round.start;
        announce("cancel",round,null);
      }
      begin(at,round.owner,round.previous);
    }else if(round.idle){
      begin(at,round.owner,round.previous,{manual:rules.schedule==="manual",midSlot:true});
    }else{
      // Keep the same round ID, HP fraction, seats, pending hits and death
      // deadlines. New protection and revive timers apply on the next event.
      if(old.hp!==rules.hp)round.hp=round.hp/old.hp*rules.hp;
      const incumbent=round.rows.find(r=>r.id===round.owner?.id);
      if(incumbent)incumbent.captures+=rules.opening-old.opening;
      // Switching the schedule never reassigns a match already in progress.
      round.end=revisedEnd(old,rules,at,round.end);
      if(round.hp>0&&round.hp<rules.hp&&
        (old.regenDelay!==rules.regenDelay||old.regenInterval!==rules.regenInterval||old.regenPercent!==rules.regenPercent)){
        round.metalRegenAt=rules.regenPercent?at+(rules.regenDelay+rules.regenInterval)*1000:0;
      }
    }
    dirty=true;
  }
  function due(job){
    return job.mode==="next" ? (round.idle ? round.nextStart??Infinity : round.end) : job.due;
  }
  function order(){queue.sort((a,b)=>due(a)-due(b)||a.id-b.id);}
  function finish(at){
    const finished=round;
    const rows=standings(round.rows,round.owner?.id,round.holder,rules.hold);
    const top=rows[0];
    const winner=top && (top.score>0 || top.kills>(rows[1]?.kills??0) || top.openingOwner) ? identity(top) : null;
    // Award the declared winner after all tiebreaks. The final holder's
    // ranking bonus has already been applied and does not grant merit.
    if(reportProgress)for(const row of rows){
      const won=row.id===winner?.id;
      row.merit=warMerit(breaks(row),row.kills,won);
      if(won)row.winnerMerit=meritRules.winner;
      // Replace pending XP with final event counts and the winner flag.
      if(row.merit>0)queueProgress(row,won);
    }
    const result={start:round.start,end:round.end,winner,rows};
    if(finished.castle){
      result.castle=finished.castle;
      castles[finished.castle]=winner;
      played[finished.castle]=finished.battleDay;
    }
    // Always settle with the old scoring rules before installing a next-round
    // change, even when a scheduled job coincides with the exact cutoff.
    let switched=false;
    while(queue.length && due(queue[0])<=finished.end){
      const job=queue.shift();
      rules=job.rules;activeId=job.id;switched=true;
    }
    begin(at,winner,result,{earliest:finished.end,manual:switched&&rules.schedule==="manual"});
    persist();
    announce("result",{...finished,rows},winner ? top : null);
  }
  function boundary(at){
    if(failed){
      if(at-lastSave>1000){lastSave=at;persist();}
      if(failed)return;
    }
    // Advance in time order. Never synthesize battles in disabled windows.
    while(!failed){
      order();
      const job=queue[0], when=job?due(job):Infinity;
      if(round.idle){
        if(when<=at && when<=(round.nextStart??Infinity)){
          queue.shift();applyRules(job,when);persist();continue;
        }
        if(round.nextStart==null||round.nextStart>at)return;
        begin(Math.min(at,when),round.owner,round.previous,{earliest:round.nextStart});
        persist();continue;
      }
      if(when<=at && when<round.end){
        regenerateMetal(when);
        queue.shift();applyRules(job,when);persist();continue;
      }
      if(!battleEnded(at))return regenerateMetal(at);
      const cutoff=Math.min(round.restartAt||round.end,round.end);
      for(const receipt of pending.values())resolveHit(receipt,receipt.amount,cutoff-1);
      if(at<round.end){restartBattle();persist();return;}
      finish(when>round.end && when<=at ? round.end : at);
    }
  }
  function accept(change){
    cursor=change.id;
    if(change.mode==="cancel")queue=queue.filter(job=>job.id!==change.target);
    else if(change.mode==="now")applyRules(change,change.at);
    else queue.push({id:change.id,mode:change.mode,due:change.due??null,rules:change.rules});
    order();
    persist();
  }
  if(!resuming && initial!==defaults){
    begin(last,owner,null,{earliest:last-24*HOUR});
    dirty=true;
  }
  // A committed command survives a crash between the SQLite commit and
  // journal rename. No untrusted input is applied directly to the arena.
  for(const change of commands.since(cursor)){
    if(!validRules(change.rules)&&change.mode!=="cancel")throw Error("Corrupt war settings log");
    boundary(change.at);accept(change);
  }
  const version=()=>[cursor,activeId,round.start,!!round.idle].join("/");
  // Forecast the first playable slot without applying commands, changing the
  // ledger, or exposing the private command queue. A "next" command follows
  // the current cutoff (or next opening) even if another command moves it.
  function previewSchedule(){
    const scheduleChanges=[], completed={...played};
    let settings=rules,end=round.idle?null:round.end;
    if(round.castle)completed[round.castle]=round.battleDay;
    let nextStart=round.idle?round.nextStart:nextOpening(end,settings,completed);
    let nextCastle=castleAt(settings,nextStart);
    const pending=queue.slice();
    while(pending.length){
      const when=job=>job.mode==="next"?(end??nextStart??Infinity):job.due;
      pending.sort((a,b)=>when(a)-when(b)||a.id-b.id);
      const job=pending.shift(), at=when(job), old=settings;
      settings=job.rules;
      const change=timetable(settings);
      if(JSON.stringify(change)!==JSON.stringify(timetable(old)) ||
         (change.enabled && change.schedule==="manual" && end==null)){
        scheduleChanges.push({mode:job.mode,effectiveAt:Number.isFinite(at)?at:null,
          ...(!old.enabled && change.enabled?{reopens:true}:{}),...change});
      }
      if(!Number.isFinite(at) || (nextStart!=null && nextStart<at))continue;
      const settling=end===at;
      if(end!=null && end<=at)end=null;
      if(!settings.enabled){
        if(end!=null && round.castle)delete completed[round.castle];
        end=nextStart=nextCastle=null;
      }else if(end!=null){
        end=revisedEnd(old,settings,at,end);
        nextStart=nextOpening(end,settings,completed);
        nextCastle=castleAt(settings,nextStart);
      }else{
        const slot=settings.schedule==="manual"?at:currentSlot(settings,at);
        const opens=slot!=null && (!settling||slot===at) && !alreadyPlayed(slot,settings,completed);
        nextStart=opens?at:nextOpening(at,settings,completed);
        nextCastle=castleAt(settings,opens?slot:nextStart);
      }
    }
    return {nextStart,nextCastle,scheduleChanges};
  }
  function scheduleStatus(admin=false){
    const projected=!admin && queue.length ? previewSchedule():null;
    const nextStart=projected?projected.nextStart:round.idle?round.nextStart:nextOpening(round.end,rules,
      round.castle?{...played,[round.castle]:round.battleDay}:played);
    const info={nextStart};
    if(!admin)info.scheduleChanges=projected?.scheduleChanges??[];
    if(projected)info.nextCastle=projected.nextCastle;
    if(castles && (round.castle || rules.schedule==="dual")){
      info.castle=round.castle??null;
      if(!projected)info.nextCastle=castleAt(rules,nextStart);
      info.castles=admin?{left:castles.left?.name??null,right:castles.right?.name??null}:castles;
    }
    return info;
  }
  function manage(actor,request={}){
    const at=now();boundary(at);
    if(!actor)return {error:"denied"};
    if(failed)return {error:"unavailable"};
    if(request.mode!=="read"){
      if(request.version!==version())return {error:"changed"};
      const {mode,due:when,target,rules:settings}=request;
      if(mode==="now"&&!round.idle&&settings?.enabled===false&&request.confirmCancel!==round.start)
        return {error:"confirm_cancel"};
      let cmd;
      if(mode==="cancel"){
        if(!queue.some(q=>q.id===target))return {error:"changed"};
        cmd={mode,target};
      }else{
        if(!["now","at","next"].includes(mode)||!validRules(settings))return {error:"invalid"};
        if(mode==="at" && (!Number.isSafeInteger(when)||when<=at||when>at+366*24*HOUR||
            queue.some(job=>job.due===when)))return {error:"invalid_time"};
        if(mode==="next" && ((round.idle&&!round.nextStart)||queue.some(j=>j.mode==="next")))return {error:"no_next"};
        if(mode!=="now" && queue.length>=20)return {error:"full"};
        cmd={mode,rules:{...settings},due:mode==="at"?when:null};
      }
      accept(commands.record(actor,at,cmd,rules));
      boundary(at);
      if(failed)return {error:"unavailable"};
    }
    return {version:version(),activeId,rules,now:at,start:round.start,end:round.end,open:!round.idle,
      ...scheduleStatus(true),hp:round.hp,
      players:[...players.values()].filter(p=>!p.offline).length,owner:round.owner?.name??null,
      queue:queue.map(q=>({...q,effectiveAt:Number.isFinite(due(q))?due(q):null})),history:commands.recent()};
  }
  function status() {
    const at=now();boundary(at);
    return {protocol:WAR_PROTOCOL,now:at,start:round.start,end:round.end,owner:round.owner,holder:round.holder,
      open:!round.idle,cancelledStart,...scheduleStatus(),rules,holdPoints:rules.hold,
      ...(reportProgress?{meritRules}:{}),
      epoch:round.sequence,restartAt:round.restartAt,metalProtectedUntil:round.metalProtectedUntil,metal:round.hp,maxMetal:rules.hp,rows:rank(),previous:round.previous,paused:failed,
      level:round.level,exp:round.exp};
  }
  const drawCorner=()=>corners[Math.floor(random()*corners.length)];
  function assignSpawnPoint(p,[x,y]=drawCorner(),slot=0) {
    p.x=(x+.5+[0,-1,1][slot])*CELL;
    p.y=(y+.5)*CELL;
  }
  // A downed seat cannot move. Its last accepted position is also its
  // revival position, even if the player reconnects after the countdown.
  function beginLife(p,at) {
    p.hp=p.mhp;p.face=0;p.respawn=0;p.protect=at+2200;p.life=(p.life||0)+1;
    p.attack=0;p.lastMove=at;
    dirty=true;
  }
  function prepare({user,profile:rawProfile,build:loadout}) {
    const clean=validatePartyProfile(rawProfile);
    const job=clean?.look.promotion??clean?.look.job;
    const build=clean&&warBuild(job,loadout,clean.look.gender);
    if(!build)return {error:"build"};
    if(rawProfile.look.equip?.falcon===true)clean.look.equip.falcon=true;
    const look=warAppearance(job,clean.look,build.gear.weapon);
    const old=seats.get(user.seat);
    if(old&&old.guild!==user.guild)return {error:"switched"};
    if(old&&(old.look.job!==job||JSON.stringify(old.build)!==JSON.stringify(build)))return {error:"locked",build:old.build,job:old.look.job};
    return {user,clean,job,look,build,old};
  }
  // A takedown applies to the live display only. The opening owner may be
  // shared with the previous settlement, so always replace it rather than
  // mutating the winner object. Never rewrite a completed round.
  function setEmblemRemovals(values) {
    if(!Array.isArray(values)||values.some(d=>typeof d!=="string" || !/^[a-f0-9]{64}$/.test(d)))
      throw Error("Invalid removal feed");
    if(!values.length)return;
    boundary(now());
    const removed=new Set(values);
    let changed=false;
    function strip(row){
      if(!row?.pixels)return row;
      const key=createHash("sha256").update(row.id+"\x1f"+row.pixels).digest("hex");
      if(!removed.has(key))return row;
      changed=true;
      const {pixels,...clean}=row;
      return clean;
    }
    round.rows=round.rows.map(strip);
    round.owner=strip(round.owner);
    if(castles)for(const side of ["left","right"])castles[side]=strip(castles[side]);
    if(changed){revision++;dirty=true;persist();}
  }
  function updateCastleEmblem(row){
    if(!castles)return;
    for(const side of ["left","right"]){
      if(castles[side]?.id===row.id)castles[side]=identity(row);
    }
  }
  // Only the server-redeemed pass supplies artwork, never a client profile.
  function refreshEmblem(user) {
    const row=round.rows.find(r=>r.id===user.guild);
    if(!row || failed || now()>=round.end)return;
    const badge=crest(user);
    if(row.emblem===badge.emblem && row.pixels===badge.pixels)return;
    delete row.pixels;
    Object.assign(row,badge);
    // The previous winner is an immutable snapshot, even for a repeat owner.
    if(round.owner?.id===row.id)round.owner=identity(row);
    updateCastleEmblem(row);
    revision++;
    dirty=true;
  }
  function admit({user,clean,job,look,build,old},at,corner,slot) {
    let row=round.rows.find(r=>r.id===user.guild);
    if(!row){
      row={id:user.guild,name:user.name,...crest(user),captures:0,kills:0,reached:0};
      round.rows.push(row);
      updateCastleEmblem(row);
    }else refreshEmblem(user);
    let p=old;
    if(!p||p.waiting) {
      const stats=warStats(job,build);
      p={id:old?.id??++serial,life:old?.life??0,name:clean.name,guild:user.guild,build,stats,mhp:stats.mhp,
        deaths:old?.deaths??0,revive:stats.revives||0};
      beginLife(p,at);
      seats.set(user.seat,p);
    }
    if(corner)assignSpawnPoint(p,corner,slot);
    if(p.rollSeed===undefined){
      p.rollSeed=randomInt(0x100000000);
      p.picks=[];
      p.gems={};
      p.boxes={};
    }
    // A visit can refresh the display without resetting the locked kit or HP.
    p.look=look;
    p.skills=warSkillSelection(job,build,clean.look.gender).equipped;
    p.offline=0;p.ready=false;p.seq=0;p.lastPacket=at;p.lastMove=at;
    p.moveCredit=48;
    if(p.respawn && at>=p.respawn)beginLife(p,at);
    players.set(p.id,p);revision++;
    dirty=true;
    return {id:p.id,spawn:pose(p),profile:{name:p.name,look:p.look},rollSeed:p.rollSeed,picks:[...p.picks]};
  }
  // The client sends pickup IDs, never an XP amount. A monster can contribute
  // to the whole battlefield once, and only its credited killer can collect it.
  function collect(id,ids){
    const p=players.get(id);
    if(!p||p.offline||failed||battleEnded(now())||!Array.isArray(ids)||ids.length>64)return false;
    for(const nid of ids){
      if(!Number.isSafeInteger(nid)||nid>=0||!Object.hasOwn(p.gems,nid))continue;
      round.exp+=p.gems[nid];
      delete p.gems[nid];
      dirty=true;
    }
    const before=round.level;
    while(round.exp>=warXpNext(round.level)){
      round.exp-=warXpNext(round.level);
      round.level++;
    }
    if(before!==round.level)persist();
    return !failed;
  }
  function pickChest(id,index,choice,box){
    const p=players.get(id);
    if(!p||p.offline||failed||battleEnded(now())||!Number.isSafeInteger(index)||index<0||
       index>=chestLimit(round.level)||index>p.picks.length||!Number.isInteger(choice)||choice<0||choice>2)return null;
    if(index===p.picks.length){
      const paid=index>=guaranteedChests(round.level);
      if(paid&&(!Number.isSafeInteger(box)||!Object.hasOwn(p.boxes,box)))return null;
      if(Number.isSafeInteger(box))delete p.boxes[box];
      p.picks.push(choice);
      persist();
    }
    return failed?null:p.picks[index];
  }
  // A party has a single admission boundary. Validate every seat before
  // touching the roster, the ranking or anyone's hourly loadout lock.
  function joinParty(entries,start,reconnect=false){
    const at=now();boundary(at);
    if(round.idle)return {error:"closed"};
    if(failed)return {error:"unavailable"};
    if(start!==round.start)return {error:"ended"};
    if(round.restartAt)return {error:"restarting"};
    if(!entries.length||entries.length>PARTY_LIMIT||
       new Set(entries.map(e=>e.user.seat)).size!==entries.length)return {error:"party"};
    if(entries.some(e=>!e.user.seat||!e.user.guild||e.user.guild!==entries[0].user.guild))
      return {error:"party_guild"};
    // Resolve overdue hits even if admission races the next battle tick.
    settle(at);
    if(failed)return {error:"unavailable"};
    const until=Math.max(...entries.map(({user})=>seats.get(user.seat)?.respawn||0));
    if(until>at)return {error:"respawning",retryAfterMs:until-at};
    const seatsToJoin=entries.map(prepare);
    for(const [index,seat] of seatsToJoin.entries()){
      if(seat.error)return {...seat,index};
    }
    const old=seatsToJoin[0].old;
    if(reconnect&&(!old||old.waiting))return {error:"restarted"};
    const resume=entries.length===1&&old&&!old.waiting&&(reconnect||old.respawn);
    const corner=resume?null:drawCorner();
    // Persist every new roll sequence together before welcoming any member.
    const firstRoll=seatsToJoin.some(seat=>seat.old?.rollSeed===undefined);
    const joined=seatsToJoin.map((seat,i)=>admit(seat,at,corner,i));
    if(firstRoll)persist();
    return failed?{error:"unavailable"}:{joined};
  }
  function join(user,profile,build,start,reconnect=false){
    const result=joinParty([{user,profile,build}],start,reconnect);
    return result.joined?.[0]??result;
  }
  function leave(id){
    const p=players.get(id);
    if(!p)return;
    p.offline=now()+5000;
  }
  function spawn(at) {
    if(at<nextSpawn||monsters.size>=Math.min(45,6+players.size*2))return;
    nextSpawn=at+850;
    const id=++mobSerial,kind=kinds[(id-1)%kinds.length],def=WAR_MONSTERS[kind];
    const gate=gates[(id+Math.floor(random()*gates.length))%gates.length];
    const elite=id%9===0;
    const mhp=elite?def.hp*2:def.hp;
    monsters.set(-id,{id:-id,kind,...gate,hp:mhp,mhp,elite,face:0,next:at+500,attack:0});
    revision++;
  }
  function resolveHit(receipt,damage,at){
    if(!pending.delete(receipt.id))return;
    const target=players.get(receipt.to);
    if(!target||!living(target)||target.life!==receipt.life)return;
    if(receipt.from>0)record("impact",{from:receipt.from,to:receipt.to,amount:Math.min(target.hp,damage)});
    target.hp=Math.max(0,target.hp-damage);
    if(target.hp===0){
      if(target.revive>0){
        target.revive--;target.hp=target.mhp;target.protect=at+1000;
        target.life++;
        record("revive",{to:target.id});
      }else{
        target.deaths++;
        target.respawnMs=1000*Math.min(rules.respawnMax,rules.respawn+rules.respawnStep*(target.deaths-1));
        target.respawn=at+target.respawnMs;
        if(receipt.guild){
          const row=round.rows.find(r=>r.id===receipt.guild);
          row.kills++;
          queueProgress(row);
          record("kill",{by:receipt.name,victim:target.name});
        }
      }
      persist();
    }
    dirty=true;
  }
  function hurt(from,target,damage,at){
    if(!target?.ready || !living(target) || target.protect>at || target.guild===from.guild)return;
    const amount=from.id>0?damage*(rules.pvp/100):damage;
    if(amount<=0)return;
    const hit={id:++nextReceipt,from:from.id,to:target.id,life:target.life,amount,until:at+900,
      guild:from.guild,name:from.name};
    pending.set(hit.id,hit);
    record("hurt",{id:hit.id,from:from.id,to:hit.to,amount,life:hit.life});
  }
  // Clients resolve evasion, armor, immunity, shields and card reactions via
  // hurtPlayer. Missing receipts spend the original hit, never skip it.
  function settle(at){
    for(const hit of pending.values())if(at>=hit.until)resolveHit(hit,hit.amount,at);
  }
  function restartBattle(){
    round.restartAt=0;
    round.hp=rules.hp;
    round.metalRegenAt=0;
    round.level=1;round.exp=0;
    // Any remaining death timer began after the capture, during live combat.
    for(const [key,{id,life,deaths,respawn,respawnMs,name,guild,look,build,stats,mhp}] of seats){
      seats.set(key,{id,life,deaths,respawn,respawnMs,name,guild,look,build,stats,mhp,hp:mhp,waiting:true});
    }
    players.clear();monsters.clear();pending.clear();budgets.clear();
    host=null;nextSpawn=0;events=[];revision++;
  }
  function damage(p,hit,at){
    if(!Array.isArray(hit))return;
    const [id,amount,epoch,stun,slow]=hit;
    const target=id===0?CENTER:id>0?players.get(id):monsters.get(id);
    if(!target || !Number.isSafeInteger(id) || !Number.isFinite(amount)||amount<=0||amount>1000000 ||
       distance(p,target)>1450 || id===0&&(at<round.metalProtectedUntil||p.guild===round.holder||epoch!==round.sequence) ||
       id>0&&(target.guild===p.guild||target.life!==epoch||!living(target)))return;
    // Limit repeated reports across reconnects, separately per target so
    // real area hits on a crowd don't consume another target's allowance.
    const key=p.id+":"+id;
    const budget=budgets.get(key)??{at,credit:MAX_HIT};
    budget.credit=Math.min(MAX_HIT,budget.credit+Math.max(0,at-budget.at)*1.5);
    const dealt=Math.min(amount,budget.credit);
    budgets.set(key,{at,credit:budget.credit-dealt});
    if(!dealt)return;
    p.protect=0;dirty=true;
    if(id===0){
      // An accepted hit may arrive before the next server frame.
      regenerateMetal(at);
      round.hp=Math.max(0,round.hp-dealt);
      if(round.hp>0){
        round.metalRegenAt=rules.regenPercent?at+(rules.regenDelay+rules.regenInterval)*1000:0;
      }else{
        const row=round.rows.find(r=>r.id===p.guild);
        creditCapture(round,row,at,rules);
        queueProgress(row);
        for(const seat of seats.values())if(seat.respawn)beginLife(seat,at);
        record("capture",{guild:row.name,by:p.name,captures:row.captures});
        persist();
        announce("capture",round,row);
      }
    }else if(id>0){
      hurt(p,target,dealt,at);
    }else{
      target.hp=Math.max(0,target.hp-dealt);
      if(!target.hp){
        monsters.delete(id);revision++;
        p.gems[id]=WAR_MONSTERS[target.kind].exp*(target.elite?5:1);
        const chest=target.elite||random()<.0025;
        if(chest)p.boxes[id]=true;
        record("slain",{id,by:p.id,...chest?{chest:true}:{}});
        p.hp=Math.min(p.mhp,p.hp+35*(1+(p.stats.potionMult||0)));
      }
    }
    if(id && (stun>0||slow>0)&&Number.isFinite(stun)&&Number.isFinite(slow))
      record("control",{to:id,stun:clamp(stun,0,1),slow:clamp(slow,0,2)});
  }
  function hostReport(list,at){
    if(!Array.isArray(list)||list.length>45)return;
    for(const row of list){
      if(!Array.isArray(row))continue;
      const [id,x,y,face,victim]=row, mob=monsters.get(id);
      if(!mob || !moved(mob,x,y,120))continue;
      if(Number.isInteger(face))mob.face=face&7;
      const target=players.get(victim), def=WAR_MONSTERS[mob.kind];
      if(!target || !target.ready || mob.next>at || distance(mob,target)>def.radius+90)continue;
      mob.next=at+1250;mob.attack=at;
      hurt(mob,target,def.damage*(mob.elite?1.5:1),at);
    }
  }
  function support(p,raw){
    const src=raw?.src;
    if(!p.skills.includes(src))return;
    const effect={src};
    if(src==="blessing" && Array.isArray(raw.buffs)){
      effect.buffs=raw.buffs.slice(0,4).filter(row=>Array.isArray(row)&&row.length===3&&
        ["blessing","castHaste","haste","regen"].includes(row[0])&&
        Number.isFinite(row[1])&&row[1]>=0&&row[1]<=1&&Number.isFinite(row[2])&&row[2]>0&&row[2]<=60);
    }else if(src==="potion_pitcher"){
      const potion=raw.potion;
      if(!potion||typeof potion.id!=="string"||potion.id.length!==36||
          players.get(potion.to)?.guild!==p.guild||!Number.isFinite(potion.amount)||!Number.isFinite(potion.regen))return;
      effect.potion={id:potion.id,to:potion.to,amount:clamp(potion.amount,0,500),regen:clamp(potion.regen,0,50)};
    }else if(["heal","sanctuary","aqua_benedicta","advanced_slim_pitcher"].includes(src)&&Number.isFinite(raw.heal)){
      effect.heal=clamp(raw.heal,0,500);
      if(src!=="heal"){
        if(!Array.isArray(raw.area)||raw.area.length!==3||!raw.area.every(Number.isFinite)||
            Math.hypot(raw.area[0]-p.x,raw.area[1]-p.y)>900||raw.area[2]<=0||raw.area[2]>520)return;
        // Slim Pitcher is centered on the caster, unlike a ground-targeted zone.
        effect.area=src==="advanced_slim_pitcher"?[p.x,p.y,raw.area[2]]:raw.area;
      }
    }else return;
    record("support",{from:p.id,guild:p.guild,effect,x:p.x,y:p.y});
  }
  function control(id,input){
    const at=now();
    if(queue.length && due(queue[0])<=at)boundary(at);
    const p=players.get(id);
    if(!p||p.offline||battleEnded(at)||failed||input?.t!=="native"||
       !Number.isSafeInteger(input.seq)||input.seq<=p.seq||input.life!==p.life)return;
    p.seq=input.seq;
    if(!p.ready){
      p.ready=true;
      if(!p.entered){p.protect=at+2200;p.entered=true;}
      revision++;
    }
    p.lastPacket=at;
    settle(at);
    if(!living(p))return;
    p.moveCredit=Math.min(220,p.moveCredit+clamp(at-p.lastMove,0,500)*.55);p.lastMove=at;
    if(Number.isFinite(input.x)&&Number.isFinite(input.y)){
      const delta=Math.hypot(input.x-p.x,input.y-p.y);
      if(moved(p,input.x,input.y,p.moveCredit))p.moveCredit-=delta;
    }
    if(Number.isInteger(input.face))p.face=input.face&7;
    if(Array.isArray(input.receipts))for(const row of input.receipts.slice(0,64)){
      if(!Array.isArray(row))continue;
      const [key,value]=row, hit=pending.get(key);
      if(hit?.to===id&&Number.isFinite(value)&&value>=0&&value<=Math.ceil(hit.amount*1.2))
        resolveHit(hit,value,at);
    }
    if(!living(p))return;
    if(input.heal>0&&Number.isFinite(input.heal)){
      if(!p.healAt||at-p.healAt>=1000){p.healAt=at;p.healed=0;}
      const amount=Math.min(input.heal,Math.max(0,p.mhp*.35-p.healed),p.mhp-p.hp);
      p.healed+=amount;p.hp+=amount;
    }
    if(Array.isArray(input.casts))for(const cast of input.casts.slice(0,8)){
      if(!validDuelCast(cast))continue;
      const skill=cast[0].replace(/@bow$/,"");
      if(!p.skills.includes(skill)&&skill!==WAR_WEAPONS[p.build.gear.weapon].attack)continue;
      if(skill==="advanced_martyr")p.hp=Math.max(1,p.hp-p.mhp*.05);
      p.attack=at;
      record("cast",{from:id,cast});
    }
    if(Array.isArray(input.support))for(const effect of input.support.slice(0,8))support(p,effect);
    if(Array.isArray(input.hits))for(const hit of input.hits.slice(0,64)){
      damage(p,hit,at);
    }
    if(id===host)hostReport(input.mobs,at);
    dirty=true;
  }
  function tick() {
    const at=now();
    boundary(at);
    if(!failed){
      settle(at);
      for(const p of players.values()){
        if(p.offline&&p.offline<=at){players.delete(p.id);revision++;continue;}
        // During the five-second disconnect grace period, leave the revival
        // to admit() so a late exit cannot turn it into a fresh corner spawn.
        if(!p.offline&&p.respawn&&at>=p.respawn)beginLife(p,at);
      }
      if(!eligible(players.get(host)))host=[...players.values()].find(eligible)?.id??null;
      if(host)spawn(at);
      if(at-last>=5000){
        for(const [key,budget] of budgets)if(at-budget.at>5000)budgets.delete(key);
        last=at;
      }
      if(dirty&&at-lastSave>=5000)persist();
    }
    const updates=events;events=[];
    return {start:round.start,at,end:round.end,maxMetal:rules.hp,holdPoints:rules.hold,idle:!!round.idle,host,epoch:round.sequence,restartAt:round.restartAt,metalProtectedUntil:round.metalProtectedUntil,hp:round.hp,holder:round.holder,revision,events:updates,
      level:round.level,exp:round.exp,entities:[...players.values(),...monsters.values()].map(pose),paused:failed};
  }
  function roster(){
    return [...players.values(),...monsters.values()].map(p=>p.id>0?
      {id:p.id,name:p.name,guild:p.guild,look:p.look,mhp:p.mhp}:{id:p.id,kind:p.kind,mhp:p.mhp,elite:p.elite});
  }
  return {join,joinParty,refreshEmblem,manage,setEmblemRemovals,leave,control,collect,pickChest,status,tick,save,roster,rank,subscribe,history,flushProgress,
    close(){try{save();}finally{history.close();commands.close();}},
    get start(){return round.start;},get epoch(){return round.sequence;},
    // Existing sockets retain the ending battle until its five seconds elapse.
    get battleEpoch(){return round.sequence-(round.restartAt?1:0);}};
}
