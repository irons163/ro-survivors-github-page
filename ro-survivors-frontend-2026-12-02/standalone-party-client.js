import {PARTY_VERSION, PARTY_DEFAULT_TRIP, partyText, validRoomCode, validatePartyProfile} from "./standalone-party-protocol.js";

const messages = {
  full:"隊伍已滿，最多三人。", started:"這個隊伍已經出發，請加入新的房間。", missing:"找不到房間，請確認房號。",
  name_taken:"隊伍中已有同名角色，請換一個角色加入。", capacity:"戰鬥服務目前已滿，請稍後再試。", rate:"操作過於頻繁，請稍後再試。",
  not_ready:"請等候至少兩人加入，並確認所有隊員都已準備。", leader_only:"這個操作需要由隊長執行。",
  bad_request:"房間資料無效，請重新建立隊伍。", chat_wait:"訊息送得太快，請稍後再試。",
  replaced:"這個角色已由另一個連線接手，本次連線已結束。",
  upgrade_required:"隊伍版本不同，請所有隊員更新遊戲後重新組隊。",
  bad_trip:"戰鬥服務尚未支援這個地圖或難度，請稍後再試。", already_running:"隊伍已經出發，無法更改地圖。",
  unreachable:"無法連上戰鬥服務，請確認網路後再試。", expired:"戰鬥連線已中斷，請重新建立隊伍。",
  local_only:"本機版本無法連到線上戰鬥服務。組隊請使用網頁版，或以 --party-server 連到本機戰鬥服務。",
};
export const partyErrorText = code => messages[code] ?? "戰鬥連線發生問題，請重新建立隊伍。";
const loopback = host => ["127.0.0.1","localhost","[::1]"].includes(host);

export function partyServerURL(address) {
  const url = new URL(address);
  if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1","localhost"].includes(url.hostname))) throw Error("Invalid party server URL");
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url;
}

export async function openParty({serverUrl,profile,code=null,trip=PARTY_DEFAULT_TRIP,onRoom=()=>{},onStart=()=>{},onStatus=()=>{},onError=()=>{},onChat=()=>{},WebSocketImpl=globalThis.WebSocket,fetchImpl=globalThis.fetch,pageHost=globalThis.location?.hostname}) {
  const base=partyServerURL(serverUrl), own=validatePartyProfile(profile);
  if(!own)throw Error("bad_request");
  const normalized=code===null?null:String(code).trim().toUpperCase();
  if(normalized!==null&&!validRoomCode(normalized))throw Error("missing");
  // A local page cannot reach the hosted service: its CSP and the service's
  // origin list both refuse it, and the browser reports only a network error.
  const blocked=()=>Error(loopback(pageHost)&&!loopback(base.hostname)?"local_only":"unreachable");
  let response,credentials=null;
  try{
    response=await fetchImpl(new URL(normalized?`rooms/${normalized}/join`:"rooms",base),{
      method:"POST",credentials:"omit",headers:{"content-type":"application/json"},body:JSON.stringify({v:PARTY_VERSION,profile:own,...normalized?{}:{trip}}),signal:AbortSignal.timeout(15000),
    });
  }catch{throw blocked();}
  try{credentials=await response.json();}catch{}
  if(!response.ok){
    if(typeof credentials?.error==="string")throw Error(credentials.error);
    throw response.status===403||response.status>=500?blocked():Error("bad_request");
  }
  if(!credentials)throw Error("unreachable");
  if(credentials.v!==PARTY_VERSION)throw Error("upgrade_required");
  let socket=null,closed=false,welcomed=false,runJoined=false,callbacks=null,timer=null,timeout=null,retry=500,lastRun=null,fatalReason=null;
  let room=credentials.room, reconnectDeadline=0,lastPacketAt=Date.now();
  const socketURL=new URL("socket",base);socketURL.protocol=base.protocol==="https:"?"wss:":"ws:";
  const online=()=>!closed&&welcomed&&socket?.readyState===1;
  const raw=value=>{if(socket?.readyState!==1||closed)return false;socket.send(JSON.stringify(value));return true;};
  function status(value){onStatus(value);callbacks?.status(value==="online"&&runJoined?"online":value==="online"?"connecting":value);}
  function fatal(reason){
    if(closed)return;
    fatalReason=reason;closed=true;welcomed=false;runJoined=false;clearTimeout(timer);clearTimeout(timeout);clearInterval(heartbeat);
    socket?.close();onStatus("error");onError(reason);callbacks?.fatal?.(partyErrorText(reason));
    globalThis.removeEventListener?.("online",retryNow);
    globalThis.removeEventListener?.("offline",offlineNow);
  }
  function update(value){
    if(!value||value.v!==PARTY_VERSION||value.code!==credentials.code||!Array.isArray(value.members))return;
    room=value;onRoom(room);
  }
  function receive(message){
    if(closed)return;
    lastPacketAt=Date.now();
    switch(message.t){
      case "welcome":
        welcomed=true;retry=500;reconnectDeadline=0;clearTimeout(timeout);update(message.room);status("online");
        if(callbacks)raw({t:"runReady"});
        break;
      case "room": update(message.room);break;
      case "start":
        update(message.room);
        if(room.run!==lastRun){lastRun=room.run;onStart(room);}
        break;
      case "runWelcome":
        if(!callbacks)break;
        runJoined=true;callbacks.welcome(message.me,message.host,message.mates);callbacks.status("online");break;
      case "runJoin": callbacks?.join(message.m);break;
      case "runLeave": callbacks?.leave(message.mid);break;
      case "runHost": callbacks?.host(message.mid);break;
      case "run":
        if(message.d?.k==="over")room={...room,phase:"finished"};
        if(runJoined)callbacks?.data(message.from,message.d);
        break;
      case "loot": if(runJoined)callbacks?.loot?.(message.d);break;
      case "chat": if(callbacks)callbacks.chat(message);else onChat(message);break;
      case "error": onError(message.error);break;
    }
  }
  function connect(){
    if(closed)return;
    const previous=socket;socket=null;previous?.close();
    clearTimeout(timer);welcomed=false;runJoined=false;status("connecting");
    const ws=new WebSocketImpl(socketURL.href);socket=ws;
    timeout=setTimeout(()=>{if(!welcomed&&socket===ws)ws.close();},10000);
    ws.addEventListener("open",()=>{if(socket===ws)raw({t:"hello",v:PARTY_VERSION,code:credentials.code,mid:credentials.mid,token:credentials.token});});
    ws.addEventListener("message",event=>{if(socket!==ws)return;let value;try{value=JSON.parse(event.data);}catch{return;}receive(value);});
    ws.addEventListener("error",()=>{});
    ws.addEventListener("close",event=>{
      if(closed||socket!==ws)return;
      socket=null;welcomed=false;runJoined=false;clearTimeout(timeout);status("offline");
      if(event.code===4001)return fatal("replaced");
      if(event.code===1008||event.code===1009)return fatal("expired");
      if(!reconnectDeadline)reconnectDeadline=Date.now()+25000;
      if(Date.now()>=reconnectDeadline)return fatal("expired");
      timer=setTimeout(connect,retry);retry=Math.min(5000,retry*2);
    });
  }
  function retryNow(){if(!closed&&!online()){clearTimeout(timer);connect();}}
  function offlineNow(){if(!closed){welcomed=false;runJoined=false;status("offline");socket?.close();}}
  globalThis.addEventListener?.("online",retryNow);
  globalThis.addEventListener?.("offline",offlineNow);
  const heartbeat=setInterval(()=>{
    if(online()){
      if(Date.now()-lastPacketAt>12000)offlineNow();
      else raw({t:"ping",at:Date.now()});
    }
  },5000);heartbeat.unref?.();
  connect();
  return Object.freeze({
    get room(){return room;},get me(){return credentials.mid;},get online(){return online();},get closed(){return closed;},
    setProfile:value=>raw({t:"profile",profile:value}),
    ready:ready=>raw({t:"ready",ready}),
    setTrip:trip=>raw({t:"trip",trip}),
    start:()=>raw({t:"start"}),
    say:text=>raw({t:"chat",text:partyText(text,160)}),
    createRunLink(handlers){
      callbacks=handlers;
      if(fatalReason)queueMicrotask(()=>handlers.fatal?.(partyErrorText(fatalReason)));
      else if(online())raw({t:"runReady"});
      return Object.freeze({get online(){return online()&&runJoined;},
        send:data=>online()&&runJoined&&room.phase==="running"&&raw({t:"run",d:data}),
        shareLoot:data=>online()&&runJoined&&room.phase==="running"&&raw({t:"loot",d:data}),
        say:text=>online()&&runJoined&&raw({t:"chat",text:partyText(text,160)}),
        close:()=>close(),
      });
    },
    close,
  });
  function close(){
    if(closed)return;
    raw({t:"leave"});closed=true;welcomed=false;runJoined=false;clearTimeout(timer);clearTimeout(timeout);clearInterval(heartbeat);
    globalThis.removeEventListener?.("online",retryNow);globalThis.removeEventListener?.("offline",offlineNow);socket?.close(1000,"left");socket=null;callbacks=null;
  }
}
