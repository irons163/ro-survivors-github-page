import test from "node:test";
import assert from "node:assert/strict";
import {WebSocket} from "ws";
import {createPartyServer} from "../server/party-server.mjs";
import {openParty,partyServerURL} from "../ro-survivors-frontend-2026-12-02/standalone-party-client.js";

const profile=name=>({name:"玩家"+name,look:{job:"swordsman",gender:"m",equip:{}}});
async function until(predicate){const end=Date.now()+5000;while(!predicate()){if(Date.now()>end)throw Error("party client did not converge");await new Promise(r=>setTimeout(r,10));}}

test("browser transport connects three guests, relays combat, and rejoins its original slot after a drop",async t=>{
  const app=createPartyServer(),url=await app.listen();t.after(()=>app.close());
  const sockets=[],clients=[],events=[[],[],[]];
  class LocalSocket extends WebSocket {constructor(url){super(url,{origin:"http://127.0.0.1"});sockets.push(this);}}
  const make=async(index,code)=>{
    const client=await openParty({serverUrl:url,profile:profile(["甲","乙","丙"][index]),code,WebSocketImpl:LocalSocket,
      onStart:room=>events[index].push({kind:"start",room}),onError:reason=>events[index].push({kind:"error",reason})});
    clients.push(client);t.after(()=>client.close());await until(()=>client.online);return client;
  };
  const a=await make(0,null),b=await make(1,a.room.code),c=await make(2,a.room.code);
  await until(()=>a.room.members.length===3&&a.room.members.every(m=>m.online));
  for(const peer of clients)peer.ready(true);
  await until(()=>a.room.members.every(m=>m.ready));a.start();
  await until(()=>events.every(list=>list.some(e=>e.kind==="start")));
  const links=clients.map((peer,index)=>peer.createRunLink({
    welcome:(me,host,mates)=>events[index].push({kind:"welcome",me,host,mates}),host:mid=>events[index].push({kind:"host",mid}),
    join(){},leave(){},data:(from,data)=>events[index].push({kind:"data",from,data}),status(){},chat(){},fatal:reason=>events[index].push({kind:"fatal",reason}),
  }));
  await until(()=>links.every(link=>link.online));
  links[1].send({k:"me",x:100,y:200,f:0,hp:100,mhp:100});
  await until(()=>events[0].some(e=>e.kind==="data"&&e.from===2));
  sockets[0].terminate();
  await until(()=>events[1].some(e=>e.kind==="host"&&e.mid===2));
  await until(()=>events[0].filter(e=>e.kind==="welcome").length===2&&links[0].online);
  const rejoined=events[0].filter(e=>e.kind==="welcome").at(-1);
  assert.equal(rejoined.me,1);assert.equal(rejoined.host,2);
  assert.deepEqual(events.flat().filter(e=>["fatal","error"].includes(e.kind)),[]);
});

test("browser configuration permits secure endpoints and loopback development only",()=>{
  assert.equal(partyServerURL("https://battle.example.com").href,"https://battle.example.com/");
  assert.equal(partyServerURL("http://127.0.0.1:8787").protocol,"http:");
  for(const url of ["http://battle.example.com","javascript:alert(1)","https://user:password@battle.example.com","https://battle.example.com/?token=secret"])
    assert.throws(()=>partyServerURL(url));
});

async function pvpFixture(t,SocketImpl){
  const app=createPartyServer(),url=await app.listen();t.after(()=>app.close());
  class LocalSocket extends WebSocket {constructor(address){super(address,{origin:"http://127.0.0.1"});}}
  const clients=[];
  for(const [i,name] of ["配點甲","配點乙","配點丙","配點丁"].entries()){
    const client=await openParty({serverUrl:url,profile:profile(name),mode:"pvp",code:clients[0]?.room.code??null,WebSocketImpl:i===0?SocketImpl:LocalSocket});
    clients.push(client);t.after(()=>client.close());await until(()=>client.online);
  }
  const [owner]=clients;
  for(const client of clients)client.ready(true);
  await until(()=>owner.room.members.length===4&&owner.room.members.every(m=>m.ready));owner.start();
  await until(()=>owner.room.phase==="running");
  return {owner,room:app.rooms.get(owner.room.code)};
}

test("a preparation receipt lost during reconnect resolves the original request and retains the player slot",async t=>{
  const packets=[];let drop=true;
  class InterruptedSocket extends WebSocket {
    constructor(address){super(address,{origin:"http://127.0.0.1"});}
    send(raw){const packet=JSON.parse(raw);if(packet.t==="pvpPrepare")packets.push(packet);return super.send(raw);}
    addEventListener(type,listener,options){
      if(type!=="message")return super.addEventListener(type,listener,options);
      return super.addEventListener(type,event=>{
        if(drop&&JSON.parse(event.data).t==="pvpPrepareAck"){drop=false;this.terminate();return;}
        listener(event);
      },options);
    }
  }
  const {owner,room}=await pvpFixture(t,InterruptedSocket);
  assert.equal(await owner.preparePvp(true),true);
  assert.equal(packets.length,2);assert.equal(packets[0].id,packets[1].id,"reconnect must replay the pending receipt ID");
  assert.equal(owner.me,1);assert.equal(room.members.size,4);assert.deepEqual(room.pvp.view().preparing,[1]);
  assert.equal(await owner.preparePvp(false),true);assert.deepEqual(room.pvp.view().preparing,[]);
});

test("a preparation confirmation timeout releases an accepted server gate without opening an editor",async t=>{
  let dropped,drop=true;const lost=new Promise(resolve=>dropped=resolve);
  class MissingReceiptSocket extends WebSocket {
    constructor(address){super(address,{origin:"http://127.0.0.1"});}
    addEventListener(type,listener,options){
      if(type!=="message")return super.addEventListener(type,listener,options);
      return super.addEventListener(type,event=>{
        if(drop&&JSON.parse(event.data).t==="pvpPrepareAck"){drop=false;dropped();return;}
        listener(event);
      },options);
    }
  }
  const {owner,room}=await pvpFixture(t,MissingReceiptSocket);
  t.mock.timers.enable({apis:["setTimeout"]});
  const pending=owner.preparePvp(true);await lost;
  assert.deepEqual(room.pvp.view().preparing,[1]);
  const rejected=assert.rejects(pending,/無法確認開場狀態/);t.mock.timers.tick(10000);await rejected;
  t.mock.timers.reset();await until(()=>room.pvp.view().preparing.length===0);
  assert.equal(owner.online,true);assert.equal(room.phase,"running");
});

test("overlapping loading and editor preparation requests both recover their receipts after reconnect",async t=>{
  const packets=[];let drop=true;
  class InterruptedSocket extends WebSocket {
    constructor(address){super(address,{origin:"http://127.0.0.1"});}
    send(raw){const packet=JSON.parse(raw);if(packet.t==="pvpPrepare")packets.push(packet);return super.send(raw);}
    addEventListener(type,listener,options){
      if(type!=="message")return super.addEventListener(type,listener,options);
      return super.addEventListener(type,event=>{
        if(drop&&JSON.parse(event.data).t==="pvpPrepareAck"){drop=false;this.terminate();return;}
        listener(event);
      },options);
    }
  }
  const {owner,room}=await pvpFixture(t,InterruptedSocket);
  const loading=owner.preparePvp(true,null,false),editing=owner.preparePvp(true);
  assert.deepEqual(await Promise.all([loading,editing]),[true,true]);
  assert.deepEqual(packets.map(p=>p.id),[1,2,1,2]);
  assert.equal(room.members.get(1).editing,true);
  assert.deepEqual(room.pvp.view().preparing,[1]);
  assert.equal(await owner.preparePvp(false),true);
});

test("an editor confirmation timeout preserves a pre-existing asset-loading gate",async t=>{
  let dropped,drop=false;const lost=new Promise(resolve=>dropped=resolve);
  class MissingReceiptSocket extends WebSocket {
    constructor(address){super(address,{origin:"http://127.0.0.1"});}
    addEventListener(type,listener,options){
      if(type!=="message")return super.addEventListener(type,listener,options);
      return super.addEventListener(type,event=>{
        if(drop&&JSON.parse(event.data).t==="pvpPrepareAck"){drop=false;dropped();return;}
        listener(event);
      },options);
    }
  }
  const {owner,room}=await pvpFixture(t,MissingReceiptSocket);
  assert.equal(await owner.preparePvp(true,null,false),true);
  drop=true;t.mock.timers.enable({apis:["setTimeout"]});
  const pending=owner.preparePvp(true);await lost;assert.equal(room.members.get(1).editing,true);
  const rejected=assert.rejects(pending,/無法確認開場狀態/);t.mock.timers.tick(10000);await rejected;t.mock.timers.reset();
  await until(()=>room.members.get(1).editing===false);
  assert.deepEqual(room.pvp.view().preparing,[1]);
  assert.equal(await owner.preparePvp(false),true);assert.deepEqual(room.pvp.view().preparing,[]);
});
