import test from "node:test";
import assert from "node:assert/strict";
import {WebSocket} from "ws";
import {createPartyServer,partyOriginMatcher} from "../server/party-server.mjs";
import {PARTY_VERSION} from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

const profile=name=>({name:"玩家"+name,look:{job:"swordsman",gender:"m",hair:1,hairColor:0,cloth:0,equip:{weapon:1101}}});
test("production configuration fails closed on missing origins or invalid admission limits",()=>{
  assert.throws(()=>createPartyServer({maxRooms:NaN}),/MAX_ROOMS/);
  assert.throws(()=>createPartyServer({maxRooms:0}),/MAX_ROOMS/);
  assert.throws(()=>createPartyServer({allowLocal:false}),/ALLOWED_ORIGINS/);
});
test("allowed origins accept exact sites and one-label wildcards such as every GitHub Pages fork",async t=>{
  const allowed=partyOriginMatcher(["https://ro.philforge.com","https://*.github.io"]);
  for(const origin of ["https://ro.philforge.com","https://irons163.github.io","https://unknown-ai-game.github.io","https://Some-Player.github.io"])assert.equal(allowed(origin),true,origin);
  for(const origin of ["https://github.io","https://a.b.github.io","http://player.github.io","https://player.github.io.evil.example","https://evil-github.io","https://-bad.github.io","https://ro.philforge.com.evil.example",undefined,"null"])assert.equal(allowed(origin),false,String(origin));
  for(const entry of ["*","https://*","https://*.io","https://*.*.github.io","https://a*.github.io","https://ro.philforge.com/path"])assert.throws(()=>partyOriginMatcher([entry]),/ALLOWED_ORIGINS/,entry);
  // The wildcard also gates the real HTTP and WebSocket admission paths.
  const app=createPartyServer({origins:["https://*.github.io"],allowLocal:false}),base=await app.listen(0,"127.0.0.1");t.after(()=>app.close());
  const fork=await fetch(base+"/rooms",{method:"POST",headers:{origin:"https://player.github.io","content-type":"application/json"},body:JSON.stringify({v:PARTY_VERSION,profile:profile("甲")})});
  assert.equal(fork.status,201);assert.equal(fork.headers.get("access-control-allow-origin"),"https://player.github.io");
  const other=await fetch(base+"/rooms",{method:"POST",headers:{origin:"https://player.gitlab.io","content-type":"application/json"},body:JSON.stringify({v:PARTY_VERSION,profile:profile("乙")})});
  assert.equal(other.status,403);
});
async function request(base,path,value){const r=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({v:PARTY_VERSION,...value})});return {status:r.status,...await r.json()};}
async function connect(base,credentials){
  const ws=new WebSocket(base.replace(/^http/,"ws")+"/socket",{origin:"http://127.0.0.1"});
  const messages=[],waiters=[];
  ws.on("message",raw=>{const value=JSON.parse(raw);messages.push(value);for(const waiter of [...waiters])if(waiter.predicate(value)){waiters.splice(waiters.indexOf(waiter),1);clearTimeout(waiter.timer);waiter.resolve(value);}});
  const next=predicate=>new Promise((resolve,reject)=>{const waiter={predicate,resolve,timer:setTimeout(()=>reject(Error("Timed out waiting for room event")),3000)};waiters.push(waiter);});
  await new Promise((resolve,reject)=>{ws.once("open",resolve);ws.once("error",reject);});
  const welcome=next(m=>m.t==="welcome");ws.send(JSON.stringify({t:"hello",v:PARTY_VERSION,...credentials}));await welcome;
  return {ws,messages,next,send:value=>ws.send(JSON.stringify(value))};
}

test("three-player room enforces admission, ready state, host authority and live host handoff",async t=>{
  const app=createPartyServer(),base=await app.listen();t.after(()=>app.close());
  const owner=await request(base,"/rooms",{profile:profile("甲")});assert.equal(owner.status,201);
  // Only handshake fields belong on the socket; tokens never appear in a room snapshot.
  const clean=c=>({code:c.code,mid:c.mid,token:c.token});
  const a=await connect(base,clean(owner));
  const second=await request(base,`/rooms/${owner.code}/join`,{profile:profile("乙")});
  const b=await connect(base,clean(second));
  const third=await request(base,`/rooms/${owner.code}/join`,{profile:profile("丙")});
  const c=await connect(base,clean(third));
  assert.equal((await request(base,`/rooms/${owner.code}/join`,{profile:profile("第四人")})).error,"full");
  assert.equal(JSON.stringify(a.messages).includes(owner.token),false);
  // Only the leader changes the trip; a change clears everyone's readiness.
  let error=b.next(m=>m.t==="error");b.send({t:"trip",trip:{stage:"sewer",diff:{count:1,damage:1,hp:1,speed:1,events:1}}});assert.equal((await error).error,"leader_only");
  error=a.next(m=>m.t==="error");a.send({t:"trip",trip:{stage:"pyramid",diff:{count:1,damage:1,hp:1,speed:1,events:1}}});assert.equal((await error).error,"bad_trip");
  {const ready=b.next(m=>m.t==="room"&&m.room.members.find(x=>x.mid===2).ready);b.send({t:"ready",ready:true});await ready;}
  const moved=c.next(m=>m.t==="room"&&m.room.trip.stage==="sewer");a.send({t:"trip",trip:{stage:"sewer",diff:{count:2,damage:1,hp:1.5,speed:1,events:1}}});
  const room=(await moved).room;assert.deepEqual(room.trip,{stage:"sewer",diff:{count:2,damage:1,hp:1.5,speed:1,events:1,pace:1}});
  assert.equal(room.members.some(member=>member.ready),false);
  error=a.next(m=>m.t==="error");a.send({t:"start"});assert.equal((await error).error,"not_ready");
  error=b.next(m=>m.t==="error");b.send({t:"start"});assert.equal((await error).error,"leader_only");
  for(const peer of [a,b,c]){const ready=peer.next(m=>m.t==="room"&&m.room.members.find(x=>x.mid===(peer===a?1:peer===b?2:3)).ready);peer.send({t:"ready",ready:true});await ready;}
  const started=a.next(m=>m.t==="start");a.send({t:"start"});await started;
  assert.equal((await request(base,`/rooms/${owner.code}/join`,{profile:profile("遲到")})).error,"started");
  for(const peer of [a,b,c]){const joined=peer.next(m=>m.t==="runWelcome");peer.send({t:"runReady"});await joined;}
  const mobs={k:"mobs",n:[[1,"poring",0,100,100,100,100]],u:[[1,100,100,100,0,1,0,0]],d:[],g:[],pn:[],pg:[],e:[1,0,10,0,0,0,0],tu:900};
  let forwarded=c.next(m=>m.t==="run"&&m.d.k==="mobs");a.send({t:"run",d:mobs});assert.equal((await forwarded).from,1);
  error=b.next(m=>m.t==="error");b.send({t:"run",d:mobs});assert.equal((await error).error,"host_only");
  forwarded=c.next(m=>m.t==="run"&&m.d.k==="me");b.send({t:"run",from:1,d:{k:"me",x:100,y:100,f:0,hp:50,mhp:100}});assert.equal((await forwarded).from,2,"sender IDs come from authenticated sockets");
  assert.equal(c.messages.filter(m=>m.t==="run"&&m.d.k==="mobs").length,1);
  error=b.next(m=>m.t==="error");b.send({t:"run",d:{k:"mobs",n:null,u:[],d:[],g:[]}});assert.equal((await error).error,"invalid_battle_data");
  const host=b.next(m=>m.t==="runHost");a.ws.close();assert.equal((await host).mid,2);
  forwarded=c.next(m=>m.t==="run"&&m.d.k==="mobs");b.send({t:"run",d:mobs});assert.equal((await forwarded).from,2);
  const finished=c.next(m=>m.t==="run"&&m.d.k==="over");b.send({t:"run",d:{k:"over",win:true}});assert.equal((await finished).d.win,true);
  const barrier=b.next(m=>m.t==="pong");b.send({t:"run",d:{k:"over",win:true}});b.send({t:"ping",at:1});await barrier;
  assert.equal(c.messages.filter(m=>m.t==="run"&&m.d.k==="over").length,1,"finished rooms cannot settle twice");
});

test("room service rejects untrusted origins and malformed profiles and bounds room capacity",async t=>{
  const app=createPartyServer({maxRooms:1}),base=await app.listen();t.after(()=>app.close());
  const denied=await fetch(base+"/rooms",{method:"POST",headers:{origin:"https://untrusted.invalid","content-type":"application/json"},body:JSON.stringify({profile:profile("甲")})});assert.equal(denied.status,403);
  assert.equal((await request(base,"/rooms",{profile:{name:"甲",look:{job:"../../x",gender:"m"}}})).status,400);
  assert.equal((await request(base,"/rooms",{profile:profile("甲")})).status,201);
  assert.equal((await request(base,"/rooms",{profile:profile("乙")})).error,"capacity");
});

test("a malformed UTF-8 token cannot crash the room service or impersonate a member",async t=>{
  const app=createPartyServer(),base=await app.listen();t.after(()=>app.close());
  const owner=await request(base,"/rooms",{profile:profile("甲")});
  const attacker=new WebSocket(base.replace(/^http/,"ws")+"/socket",{origin:"http://127.0.0.1"});
  attacker.on("error",()=>{});
  await new Promise(resolve=>attacker.once("open",resolve));
  const rejected=new Promise(resolve=>attacker.once("close",resolve));
  attacker.send(JSON.stringify({t:"hello",v:PARTY_VERSION,code:owner.code,mid:owner.mid,token:"é".repeat(32)}));
  assert.equal(await rejected,1008);
  assert.equal((await (await fetch(base+"/health")).json()).ok,true);
  const real=await connect(base,{code:owner.code,mid:owner.mid,token:owner.token});
  assert.equal(real.messages[0].me,owner.mid);
});

test("authenticated reconnect fences a half-open socket and retains one player slot",async t=>{
  const app=createPartyServer(),base=await app.listen();t.after(()=>app.close());
  const owner=await request(base,"/rooms",{profile:profile("甲")}),credentials={code:owner.code,mid:owner.mid,token:owner.token};
  const first=await connect(base,credentials);
  const fenced=new Promise(resolve=>first.ws.once("close",resolve));
  const replacement=await connect(base,credentials);
  assert.equal(await fenced,4001);
  assert.equal(replacement.messages[0].me,owner.mid);
  assert.equal(replacement.messages[0].room.members.length,1);
  const pong=replacement.next(message=>message.t==="pong");replacement.send({t:"ping",at:1});assert.equal((await pong).at,1);
});

test("shared loot reaches every member, replays after disconnect, and rejects non-host awards",async t=>{
  const app=createPartyServer(),base=await app.listen();t.after(()=>app.close());
  const owner=await request(base,"/rooms",{profile:profile("甲")});
  const credentials=[owner,await request(base,`/rooms/${owner.code}/join`,{profile:profile("乙")}),await request(base,`/rooms/${owner.code}/join`,{profile:profile("丙")})];
  const peers=[];
  for(const member of credentials)peers.push(await connect(base,{code:member.code,mid:member.mid,token:member.token}));
  for(const peer of peers){const ready=peer.next(m=>m.t==="room"&&m.room.members.find(x=>x.mid===peers.indexOf(peer)+1).ready);peer.send({t:"ready",ready:true});await ready;}
  const started=peers[0].next(m=>m.t==="start");peers[0].send({t:"start"});await started;
  for(const peer of peers){const joined=peer.next(m=>m.t==="runWelcome");peer.send({t:"runReady"});await joined;}
  const loot={id:"shared-loot-test-0001",kind:"loot",ref:1101,value:0,quality:0,src:"poring"};
  let error=peers[1].next(m=>m.t==="error");peers[1].send({t:"loot",d:loot});assert.equal((await error).error,"host_only");
  const receipts=peers.map(peer=>peer.next(m=>m.t==="loot"));peers[0].send({t:"loot",d:loot});
  for(const receipt of await Promise.all(receipts))assert.deepEqual(receipt.d,loot);
  const gone=peers[0].next(m=>m.t==="runLeave");peers[2].ws.close();await gone;
  const card={id:"shared-loot-test-0002",kind:"card",ref:4001,value:0,quality:0};
  const second=peers[0].next(m=>m.t==="loot"&&m.d.id===card.id);peers[0].send({t:"loot",d:card});await second;
  const c=credentials[2],rejoined=await connect(base,{code:c.code,mid:c.mid,token:c.token});
  const replay=rejoined.next(m=>m.t==="loot"&&m.d.id===card.id);rejoined.send({t:"runReady"});await replay;
  assert.deepEqual(rejoined.messages.filter(m=>m.t==="loot").map(m=>m.d.id),[loot.id,card.id]);
  error=peers[0].next(m=>m.t==="error");peers[0].send({t:"loot",d:{...loot,ref:1102}});assert.equal((await error).error,"invalid_loot");
  error=peers[0].next(m=>m.t==="error");peers[0].send({t:"run",d:{k:"roll",id:1,ref:1101,quality:0,kind:"loot",secs:20}});assert.equal((await error).error,"invalid_battle_data");
});

test("cached legacy clients cannot mix rules with updated parties",async t=>{
  const app=createPartyServer(),base=await app.listen();t.after(()=>app.close());
  const legacy=await request(base,"/rooms",{v:1,profile:profile("舊版")});assert.equal(legacy.v,1);
  assert.equal((await request(base,`/rooms/${legacy.code}/join`,{profile:profile("新版")})).error,"upgrade_required");
  const current=await request(base,"/rooms",{profile:profile("新版")});assert.equal(current.v,PARTY_VERSION);
  assert.equal((await request(base,`/rooms/${current.code}/join`,{v:1,profile:profile("舊版")})).error,"upgrade_required");
});
