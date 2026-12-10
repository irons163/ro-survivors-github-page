import http from "node:http";
import {createPvpMatch} from "./pvp-match.mjs";
import {PVP_LIMIT,PVP_TRIP} from "../ro-survivors-frontend-2026-12-02/standalone-pvp-protocol.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { PARTY_VERSION, PARTY_LIMIT, PARTY_MAX_PACKET, PARTY_DEFAULT_TRIP, PARTY_HOST_MESSAGES, PARTY_TO_HOST,
  validatePartyProfile, validatePartyTrip, validateBattleData, validateSharedPartyLoot, validRoomCode, partyText } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

// An allowed origin is exact ("https://ro.example.com") or wildcards only its
// leftmost DNS label ("https://*.github.io" matches each user's Pages site, not
// github.io itself or deeper subdomains).
export function partyOriginMatcher(entries) {
  const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
  const exact = new Set(), patterns = [];
  for (const entry of entries) {
    const match = /^(https?):\/\/(\*\.)?((?:[a-z0-9-]+\.)*[a-z0-9-]+)(:\d{1,5})?$/i.exec(entry);
    if (!match || (match[2] && !match[3].includes("."))) throw new Error(`Invalid ALLOWED_ORIGINS entry: ${entry}`);
    const scheme = match[1].toLowerCase(), host = match[3].toLowerCase(), port = match[4] ?? "";
    if (!match[2]) { exact.add(`${scheme}://${host}${port}`); continue; }
    patterns.push(new RegExp(`^${scheme}://${label}\\.${host.replace(/[.-]/g, "\\$&")}${port}$`));
  }
  return origin => typeof origin === "string" && (exact.has(origin.toLowerCase()) || patterns.some(pattern => pattern.test(origin.toLowerCase())));
}

export function createPartyServer({origins=[],allowLocal=true,maxRooms=32,reconnectMs=30000,roomLifetimeMs=6*60*60*1000,now=Date.now,rateNow=now}={}) {
  if(!Number.isInteger(maxRooms)||maxRooms<1||maxRooms>1024)throw new RangeError("MAX_ROOMS must be an integer between 1 and 1024");
  if(!allowLocal&&!origins.length)throw new Error("ALLOWED_ORIGINS is required in production");
  const rooms = new Map(), limits = new Map(), listed = partyOriginMatcher(origins);
  const allowedOrigin = origin => listed(origin) || allowLocal && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin ?? "");
  const opaque = () => randomBytes(24).toString("base64url");
  const sameToken = (a,b) => typeof a === "string" && typeof b === "string" && /^[A-Za-z0-9_-]{32}$/.test(b) && a.length === b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
  const errors = { bad_request:400, missing:404, full:409, started:409, name_taken:409, capacity:503, rate:429, upgrade_required:426 };
  const fail = code => { throw Object.assign(Error(code),{code}); };
  const live = member => member?.ws?.readyState === WebSocket.OPEN;
  function send(member, message) {
    if (!live(member)) return false;
    if (member.ws.bufferedAmount > PARTY_MAX_PACKET * 2) { member.ws.close(1008,"slow connection"); return false; }
    member.ws.send(JSON.stringify(message));return true;
  }
  const memberView = member => ({mid:member.mid,name:member.profile.name,look:member.profile.look,...member.team!==undefined?{team:member.team}:{}});
  const hostFor = (room,member) => room.mode==="pvp" ? room.hosts[member.team] : room.host;
  const teammates = (room,member) => [...room.members.values()].filter(other=>room.mode!=="pvp"||other.team===member.team);
  const teamBroadcast = (room,member,message,except=0) => {for(const other of teammates(room,member))if(other.mid!==except)send(other,message);};
  function handoff(room,member){
    if(room.mode!=="pvp")return false;
    const next=teammates(room,member).find(other=>other.running&&live(other));
    if(room.hosts[member.team]===member.mid&&next){room.hosts[member.team]=next.mid;teamBroadcast(room,member,{t:"runHost",mid:next.mid});room.pvp?.welcome(next);}
    return true;
  }
  const view = room => ({v:room.version,code:room.code,phase:room.phase,leader:room.leader,host:room.host,
    trip:room.trip,run:room.run,...room.mode==="pvp"?{mode:"pvp",hosts:room.hosts,pvp:room.pvp?.view()}: {},members:[...room.members.values()].map(member => ({...memberView(member),online:live(member),ready:member.ready}))});
  const broadcast = (room,message,except=0) => {for(const member of room.members.values())if(member.mid!==except)send(member,message);};
  const announce = room => broadcast(room,{t:"room",room:view(room)});
  const active = room => [...room.members.values()].filter(member => member.running && live(member));
  function limited(key, amount, maximum, windowMs) {
    const time=rateNow(), old=limits.get(key);
    const entry=old && time-old.at<windowMs ? old : {at:time,count:0};
    entry.count+=amount;limits.set(key,entry);
    return entry.count>maximum;
  }
  function credentials(room, member) { return {v:room.version,code:room.code,mid:member.mid,token:member.token,room:view(room)}; }
  function add(room, profile) {
    if (room.phase!=="lobby") fail("started");
    if (room.members.size>=(room.mode==="pvp"?PVP_LIMIT:PARTY_LIMIT)) fail("full");
    if ([...room.members.values()].some(member=>member.profile.name.toLowerCase()===profile.name.toLowerCase())) fail("name_taken");
    const member={mid:room.nextMid++,profile,token:opaque(),ws:null,ready:false,running:false,disconnectedAt:now(),lastSeenAt:now()};
    if(room.mode==="pvp")member.team=[0,1].find(team=>[...room.members.values()].filter(m=>m.team===team).length<2);
    room.members.set(member.mid,member);return member;
  }
  function remove(room, member) {
    if (!room.members.delete(member.mid)) return;
    member.running=false;
    teamBroadcast(room,member,{t:"runLeave",mid:member.mid});
    const candidates=active(room), online=[...room.members.values()].filter(live);
    if (room.leader===member.mid) room.leader=(online[0] ?? [...room.members.values()][0])?.mid ?? 0;
    if (!handoff(room,member) && room.host===member.mid && candidates.length) {
      room.host=candidates[0].mid;broadcast(room,{t:"runHost",mid:room.host});
    }
    announce(room);
    if(!room.members.size)rooms.delete(room.code);
  }
  function disconnected(room,member,socket) {
    if(member.ws!==socket)return;
    member.ws=null;member.disconnectedAt=now();member.ready=false;
    const wasRunning=member.running;member.running=false;
    if(wasRunning){
      teamBroadcast(room,member,{t:"runLeave",mid:member.mid});
      if(!handoff(room,member)&&room.host===member.mid){
        const next=active(room)[0];
        if(next){room.host=next.mid;broadcast(room,{t:"runHost",mid:next.mid});}
      }
    }
    if(!wasRunning&&room.mode==="pvp"&&room.phase==="running")handoff(room,member);
    if(room.phase==="lobby" && room.leader===member.mid){const next=[...room.members.values()].find(live);if(next)room.leader=next.mid;}
    announce(room);
  }
  async function body(request) {
    let size=0, chunks=[];
    for await(const chunk of request){size+=chunk.length;if(size>16384)fail("bad_request");chunks.push(chunk);}
    try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{fail("bad_request");}
  }
  const server=http.createServer(async(request,response)=>{
    const origin=request.headers.origin;
    if(origin && !allowedOrigin(origin)){response.writeHead(403);response.end();return;}
    if(origin)response.setHeader("Access-Control-Allow-Origin",origin);
    response.setHeader("Vary","Origin");response.setHeader("Cache-Control","no-store");
    response.setHeader("Access-Control-Allow-Methods","GET, POST, OPTIONS");response.setHeader("Access-Control-Allow-Headers","content-type");
    if(request.method==="OPTIONS"){response.writeHead(204);response.end();return;}
    const json=(status,value)=>{response.writeHead(status,{"content-type":"application/json; charset=utf-8"});response.end(JSON.stringify(value));};
    const path=new URL(request.url,"http://localhost").pathname;
    if(request.method==="GET" && path==="/health"){json(200,{ok:true,v:PARTY_VERSION,limit:PARTY_LIMIT,modes:["coop","pvp"],pvpLimit:PVP_LIMIT,rooms:rooms.size});return;}
    try{
      if(request.method!=="POST")fail("missing");
      if(limited(`http:${request.socket.remoteAddress}`,1,60,60000))fail("rate");
      const value=await body(request),profile=validatePartyProfile(value.profile);
      const version=value.v??1;
      if(![1,PARTY_VERSION].includes(version))fail("upgrade_required");
      if(!profile)fail("bad_request");
      if(path==="/rooms"){
        if(rooms.size>=maxRooms)fail("capacity");
        if(value.mode!==undefined&&!["coop","pvp"].includes(value.mode))fail("bad_request");
        if(value.mode==="pvp"&&(version!==PARTY_VERSION||!Array.isArray(value.capabilities)||!value.capabilities.includes("pvp-preparation-v1")))fail("upgrade_required");
        const trip=validatePartyTrip(value.mode==="pvp"?PVP_TRIP:value.trip ?? PARTY_DEFAULT_TRIP);if(!trip)fail("bad_request");
        let code;do{code=Array.from(randomBytes(6),n=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n%32]).join("");}while(rooms.has(code));
        const room={code,version,mode:value.mode??"coop",hosts:{},phase:"lobby",trip,leader:1,host:1,nextMid:1,members:new Map(),createdAt:now(),run:null,final:null,loot:new Map()};
        const member=add(room,profile);rooms.set(code,room);json(201,credentials(room,member));return;
      }
      const match=path.match(/^\/rooms\/([A-Z2-9]{6})\/join$/);
      if(!match)fail("missing");
      const room=rooms.get(match[1]);if(!room)fail("missing");
      if(room.version!==version||room.mode==="pvp"&&(!Array.isArray(value.capabilities)||!value.capabilities.includes("pvp-preparation-v1")))fail("upgrade_required");
      const member=add(room,profile);announce(room);json(201,credentials(room,member));
    }catch(error){json(errors[error.code] ?? 500,{error:error.code ?? "internal"});}
  });
  const sockets=new WebSocketServer({noServer:true,maxPayload:PARTY_MAX_PACKET,perMessageDeflate:false});
  server.on("upgrade",(request,socket,head)=>{
    if(new URL(request.url,"http://localhost").pathname!=="/socket" || !allowedOrigin(request.headers.origin) || sockets.clients.size>=maxRooms*PVP_LIMIT*2){
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");socket.destroy();return;
    }
    sockets.handleUpgrade(request,socket,head,ws=>sockets.emit("connection",ws,request));
  });
  sockets.on("connection",ws=>{
    let room=null,member=null;
    ws.on("error",()=>{});
    const helloTimer=setTimeout(()=>ws.close(1008,"hello timeout"),5000);helloTimer.unref();
    ws.on("close",()=>{clearTimeout(helloTimer);if(room&&member)disconnected(room,member,ws);});
    ws.on("message",(raw,binary)=>{
      let packet;try{if(binary)throw Error();packet=JSON.parse(raw.toString());}catch{ws.close(1008,"invalid message");return;}
      if(!packet || typeof packet!=="object" || Array.isArray(packet)){ws.close(1008,"invalid message");return;}
      if(!member){
        if(packet.t!=="hello" || ![1,PARTY_VERSION].includes(packet.v) || !validRoomCode(packet.code)){ws.close(1008,"invalid hello");return;}
        room=rooms.get(packet.code);
        if(room && room.version!==packet.v){ws.close(1008,"version mismatch");return;}
        const candidate=room?.members.get(packet.mid);
        if(!candidate || !sameToken(candidate.token,packet.token) || candidate.disconnectedAt>0&&now()-candidate.disconnectedAt>reconnectMs&&!live(candidate)){
          ws.close(1008,"session expired");return;
        }
        // A valid reconnect fences a half-open transport without allocating a new slot.
        const previous=candidate.ws;
        member=candidate;member.ws=ws;member.disconnectedAt=0;member.lastSeenAt=now();
        if(previous&&previous!==ws)previous.close(4001,"replaced");
        clearTimeout(helloTimer);send(member,{t:"welcome",me:member.mid,room:view(room),reconnectMs});announce(room);return;
      }
      if(member.ws!==ws){ws.close(4001,"replaced");return;}
      if(limited(`messages:${member.token}`,1,240,1000) || limited(`bytes:${member.token}`,raw.length,2097152,1000)){ws.close(1008,"rate limit");return;}
      member.lastSeenAt=now();
      const reject=reason=>send(member,{t:"error",error:reason});
      if(packet.t==="ping"){send(member,{t:"pong",at:packet.at});return;}
      if(packet.t==="leave"){remove(room,member);ws.close(1000,"left");return;}
      if(packet.t==="pvpPrepare"&&room.mode==="pvp"){
        if(!Number.isSafeInteger(packet.id)||typeof packet.preparing!=="boolean"||packet.editing!==undefined&&typeof packet.editing!=="boolean")return reject("bad_request");
        const profile=packet.profile?validatePartyProfile(packet.profile):null;
        if(packet.profile&&(!profile||profile.name!==member.profile.name||profile.look.job!==member.profile.look.job||profile.look.promotion!==member.profile.look.promotion))return reject("bad_profile");
        const ok=room.phase==="running"&&room.pvp.prepare(member,packet.preparing,packet.editing??packet.preparing);
        if(ok&&profile){
          member.profile=profile;
          for(const other of active(room))if(other!==member&&other.team===member.team)send(other,{t:"runJoin",m:memberView(member)});
          announce(room);
        }
        send(member,{t:"pvpPrepareAck",id:packet.id,ok});return;
      }
      if(packet.t==="runReady"){
        if(room.phase!=="running" && room.phase!=="finished")return reject("not_running");
        const others=active(room).filter(other=>other!==member&&(room.mode!=="pvp"||other.team===member.team));
        const joinedBefore=member.running;
        member.running=true;
        if(room.mode==="pvp"&&!live(room.members.get(hostFor(room,member)))){room.hosts[member.team]=member.mid;teamBroadcast(room,member,{t:"runHost",mid:member.mid},member.mid);}
        if(room.mode!=="pvp"&&room.phase==="running"&&!active(room).some(other=>other.mid===room.host)){room.host=member.mid;broadcast(room,{t:"runHost",mid:room.host},member.mid);}
        send(member,{t:"runWelcome",me:member.mid,host:room.final?.from ?? hostFor(room,member),mates:others.map(memberView)});
        for(const loot of room.loot.values())if(room.mode!=="pvp"||loot.team===member.team)send(member,{t:"loot",d:loot.d??loot});
        if(room.mode==="pvp"){room.pvp.tick();room.pvp.welcome(member);}
        if(!joinedBefore)for(const other of others)send(other,{t:"runJoin",m:memberView(member)});
        if(room.final)send(member,{t:"run",from:room.final.from,d:room.final.d});
        return;
      }
      if(room.mode==="pvp"&&["pvpState","pvpKills","pvpAck"].includes(packet.t)){room.pvp?.handle(member,packet);return;}
      if(packet.t==="loot"){
        if(room.version!==PARTY_VERSION || room.phase!=="running" || !member.running)return reject("not_running");
        if(member.mid!==hostFor(room,member))return reject("host_only");
        const loot=validateSharedPartyLoot(packet.d);if(!loot)return reject("invalid_loot");
        const lootKey=room.mode==="pvp"?`${member.team}:${loot.id}`:loot.id;
        const entry=room.loot.get(lootKey),previous=entry?.d??entry;
        if(previous && JSON.stringify(previous)!==JSON.stringify(loot))return reject("invalid_loot");
        if(!previous && room.loot.size>=4096)return reject("capacity");
        if(!previous)room.loot.set(lootKey,room.mode==="pvp"?{team:member.team,d:loot}:loot);
        // The host also waits for this receipt. Replays are idempotent on each client.
        teamBroadcast(room,member,{t:"loot",d:previous??loot});return;
      }
      if(packet.t==="run"){
        // Telemetry already in flight when the host settles is harmless.
        if(room.phase==="finished")return;
        if(room.phase!=="running" || !member.running || !validateBattleData(packet.d))return reject("invalid_battle_data");
        const data=packet.d;
        if(room.version===PARTY_VERSION && ["roll","rollPick","rolled"].includes(data.k))return reject("invalid_battle_data");
        if(data.k==="bye"){remove(room,member);ws.close(1000,"left");return;}
        if(PARTY_HOST_MESSAGES.has(data.k) && member.mid!==hostFor(room,member))return reject("host_only");
        if(room.mode==="pvp"&&["over","win","go"].includes(data.k))return;
        if(room.mode==="pvp")room.pvp.tick();
        if(room.phase==="finished")return;
        if(data.k==="over"){room.phase="finished";room.final={from:member.mid,d:data};}
        if(PARTY_TO_HOST.has(data.k))send(room.members.get(hostFor(room,member)),{t:"run",from:member.mid,d:data});
        else for(const other of active(room))if(other!==member && (room.mode!=="pvp"||other.team===member.team) && (data.k!=="got" || other.mid===data.to))send(other,{t:"run",from:member.mid,d:data});
        if(room.phase==="finished")announce(room);
        return;
      }
      if(packet.t==="chat"){
        const text=partyText(packet.text,160);if(!text || limited(`chat:${member.token}`,1,1,900))return reject("chat_wait");
        const message={t:"chat",id:member.mid,name:member.profile.name,text};teamBroadcast(room,member,message);return;
      }
      if(room.phase!=="lobby")return reject("already_running");
      if(packet.t==="team"&&room.mode==="pvp"){
        if(![0,1].includes(packet.team))return reject("bad_request");
        if(member.team!==packet.team){const target=[...room.members.values()].filter(m=>m.team===packet.team);if(target.length>=2)target.at(-1).team=member.team;member.team=packet.team;for(const m of room.members.values())m.ready=false;}
      }else if(packet.t==="profile"){
        const profile=validatePartyProfile(packet.profile);if(!profile)return reject("bad_profile");
        if([...room.members.values()].some(other=>other!==member&&other.profile.name.toLowerCase()===profile.name.toLowerCase()))return reject("name_taken");
        member.profile=profile;member.ready=false;
      }else if(packet.t==="trip"){
        if(member.mid!==room.leader)return reject("leader_only");
        if(room.mode==="pvp")return reject("bad_trip");
        const trip=validatePartyTrip(packet.trip);if(!trip)return reject("bad_trip");
        room.trip=trip;for(const other of room.members.values())other.ready=false;
      }else if(packet.t==="ready")member.ready=packet.ready===true;
      else if(packet.t==="start"){
        if(member.mid!==room.leader)return reject("leader_only");
        if((room.mode==="pvp"&&(room.members.size!==4||[0,1].some(team=>[...room.members.values()].filter(m=>m.team===team).length!==2))) || room.members.size<2 || [...room.members.values()].some(other=>!other.ready || !live(other)))return reject("not_ready");
        room.phase="running";room.run=opaque();room.host=room.leader;
        if(room.mode==="pvp"){for(const team of [0,1])room.hosts[team]=[...room.members.values()].find(m=>m.team===team).mid;room.pvp=createPvpMatch(room,{now,send,broadcast,live});}
        broadcast(room,{t:"start",room:view(room)});
      }else return reject("unknown_message");
      announce(room);
    });
  });
  const pvpTick=setInterval(()=>{for(const room of rooms.values())if(room.phase==="running")room.pvp?.tick();},100);pvpTick.unref();
  const sweep=setInterval(()=>{
    for(const room of rooms.values()){
      if(now()-room.createdAt>roomLifetimeMs){for(const member of room.members.values())member.ws?.close(1008,"room expired");rooms.delete(room.code);continue;}
      for(const member of room.members.values()){
        if(live(member)&&now()-member.lastSeenAt>15000)member.ws.terminate();
        else if(!live(member)&&member.disconnectedAt>0&&now()-member.disconnectedAt>reconnectMs)remove(room,member);
      }
    }
    for(const [key,entry]of limits)if(rateNow()-entry.at>60000)limits.delete(key);
  },1000);sweep.unref();
  return {server,rooms,
    async listen(port=0,host="127.0.0.1"){await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,host,resolve);});return `http://${host}:${server.address().port}`;},
    async close(){clearInterval(sweep);clearInterval(pvpTick);for(const ws of sockets.clients)ws.terminate();await new Promise(resolve=>sockets.close(resolve));await new Promise(resolve=>server.close(resolve));},
  };
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=createPartyServer({origins:(process.env.ALLOWED_ORIGINS??"").split(",").map(origin=>origin.trim()).filter(Boolean),allowLocal:process.env.NODE_ENV!=="production",maxRooms:Number(process.env.MAX_ROOMS??32)});
  const address=await app.listen(Number(process.env.PORT??8787),process.env.HOST??"127.0.0.1");console.log(`Party room service listening at ${address}`);
  for(const signal of ["SIGTERM","SIGINT"])process.once(signal,()=>app.close().then(()=>process.exit(0)));
}
