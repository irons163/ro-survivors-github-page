import test from "node:test";
import assert from "node:assert/strict";
import {WebSocket} from "ws";
import {createPartyServer} from "../server/party-server.mjs";
import {openParty,partyErrorText,partyServerURL} from "../ro-survivors-frontend-2026-12-02/standalone-party-client.js";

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

test("unreachable battle service reports a clear reason instead of the generic failure",async()=>{
  const offline=()=>Promise.reject(new TypeError("Failed to fetch"));
  const denied=()=>Promise.resolve(new Response("",{status:403}));
  const attempt=async(options)=>{try{await openParty({serverUrl:"https://battle.example.com/",profile:profile("甲"),...options});}catch(error){return error.message;}};
  assert.equal(await attempt({fetchImpl:offline,pageHost:"127.0.0.1"}),"local_only");
  assert.equal(await attempt({fetchImpl:denied,pageHost:"localhost"}),"local_only");
  assert.equal(await attempt({fetchImpl:offline,pageHost:"irons163.github.io"}),"unreachable");
  assert.equal(await attempt({fetchImpl:()=>Promise.resolve(new Response("<html>",{status:502})),pageHost:"irons163.github.io"}),"unreachable");
  assert.equal(await attempt({fetchImpl:()=>Promise.resolve(Response.json({error:"full"},{status:409})),pageHost:"localhost"}),"full");
  for(const code of ["local_only","unreachable","expired"])assert.notEqual(partyErrorText(code),partyErrorText("unknown"));
});
