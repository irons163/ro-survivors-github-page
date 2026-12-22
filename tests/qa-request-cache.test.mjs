import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import {createHash} from "node:crypto";

const source=(await readFile(new URL("../qa-pages/network-only-sw.js",import.meta.url),"utf8"))
  .replaceAll("__QA_COLLISION_HASH__", createHash("sha256").update("valid").digest("hex"))
  .replaceAll("__QA_NORMAL_ASSETS__","ro-assets-test").replaceAll("__QA_NORMAL_SHELL__","ro-shell-test");
const scope="https://qa.test/game/qa/",asset=name=>new Request(`https://qa.test/game/assets/${name}`);
function worker(fetcher,packs={},controller=AbortController){
  const handlers={},stores=new Map(),messages=[];let offset=0;
  const caches={
    async open(name){if(!stores.has(name))stores.set(name,new Map());return {
      put:async(req,response)=>stores.get(name).set(req.url,response),
      delete:async req=>stores.get(name).delete(req.url),
    };},
    async match(req,{cacheName}){return stores.get(cacheName)?.get(req.url)?.clone();},
    async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);},
  };
  class Clock extends Date{static now(){return Date.now()+offset;}}
  const self={registration:{scope},skipWaiting:async()=>{},clients:{claim:async()=>{},matchAll:async()=>[
    {url:scope,postMessage:message=>messages.push(message)},
    {url:"https://qa.test/game/",postMessage:()=>assert.fail("normal page received QA message")},
  ]},addEventListener:(type,handler)=>{handlers[type]=handler;}};
  vm.runInNewContext(source.replaceAll("__QA_ASSET_PACKS__",JSON.stringify(packs)),{self,caches,fetch:fetcher,URL,Request,Response,AbortSignal,AbortController:controller,Date:Clock,setTimeout,clearTimeout,Map,Promise,atob,Uint8Array,crypto});
  return {stores,caches,messages,advance:ms=>{offset+=ms;},
    request(req){let result;handlers.fetch({request:req,respondWith:promise=>{result=promise;}});return result;},
    activate(){let result;handlers.activate({waitUntil:promise=>{result=promise;}});return result;},
  };
}

test("QA map repair bypasses both cache copies and refreshes only QA, even during a normal read", async () => {
  const request = asset("maps/endless/walk.bin");
  const qaName = "qa-pages:" + scope + ":ro-assets-test";
  let calls = 0;
  const w = worker(async req => {
    assert.equal(req.cache, "reload");
    calls++;
    return new Response("fresh");
  });
  await (await w.caches.open(qaName)).put(request, new Response("broken"));
  await (await w.caches.open("ro-assets-test")).put(request, new Response("normal"));
  const [hit, retried] = await Promise.all([w.request(request), w.request(new Request(request, {cache:"reload"}))]);
  assert.equal(await hit.text(), "broken");
  assert.equal(await retried.text(), "fresh");
  assert.equal(await (await w.request(request)).text(), "fresh");
  assert.equal(calls, 1);
  assert.equal(await w.stores.get("ro-assets-test").get(request.url).text(), "normal");
});

test("offline QA skips damaged WASM and uses the valid normal cache on the first request", async () => {
  const request = new Request("https://qa.test/game/build/collision.wasm");
  const qaName = "qa-pages:" + scope + ":ro-shell-test";
  for (const damaged of [new Response("truncated"), new Response("valid", { status: 503 })]) {
    let calls = 0;
    const w = worker(async () => { calls++; throw Error("offline"); });
    const normal = new Response("valid");
    await (await w.caches.open("ro-shell-test")).put(request, normal);
    await (await w.caches.open(qaName)).put(request, damaged);
    const response = await w.request(request);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "valid");
    assert.equal(calls, 0);
    assert.equal(w.stores.get(qaName).has(request.url), false);
    assert.equal(w.stores.get("ro-shell-test").get(request.url), normal);
  }
});

test("QA discards invalid WASM without modifying the normal worker's cache", async () => {
  const request = new Request("https://qa.test/game/build/collision.wasm");
  const qaName = "qa-pages:" + scope + ":ro-shell-test";
  let calls = 0;
  const w = worker(async req => {
    assert.equal(req.cache, "no-store");
    return new Response(++calls === 1 ? "corrupt" : "valid");
  });
  await (await w.caches.open("ro-shell-test")).put(request, new Response("old"));
  await (await w.caches.open(qaName)).put(request, new Response("truncated"));
  assert.equal((await w.request(request)).type, "error");
  assert.equal(w.stores.get(qaName).has(request.url), false);
  assert.equal(await (await w.request(request)).text(), "valid");
  assert.equal(await (await w.request(request)).text(), "valid");
  assert.equal(calls, 2);
  assert.equal(await w.stores.get("ro-shell-test").get(request.url).text(), "old");
});

test("QA coalesces identical requests, reuses cached assets, and only reads normal caches",async()=>{
  let calls=0;
  const w=worker(async()=>{calls++;return new Response("asset");});
  const responses=await Promise.all(Array.from({length:12},()=>w.request(asset("same.png"))));
  assert.equal(calls,1);
  for(const response of responses)assert.equal(await response.text(),"asset");
  assert.equal(await (await w.request(asset("same.png"))).text(),"asset");assert.equal(calls,1);
  await (await w.caches.open("ro-assets-test")).put(asset("normal.png"),new Response("normal"));
  assert.equal(await (await w.request(asset("normal.png"))).text(),"normal");assert.equal(calls,1);
  assert.equal(w.stores.get("ro-assets-test").size,1);
  await w.caches.open(`qa-pages:${scope}:old`);await w.caches.open("qa-pages:https://qa.test/other/:old");
  await w.activate();
  assert.equal(w.stores.has(`qa-pages:${scope}:old`),false);
  assert.equal(w.stores.has("ro-assets-test"),true);
  assert.equal(w.stores.has("qa-pages:https://qa.test/other/:old"),true);
});

test("HTTP 429 honors Retry-After, stops requests without retry loops, and preserves usable cached assets",async()=>{
  let calls=0;
  const w=worker(async req=>{calls++;return req.url.endsWith("limited.png")&&calls<3
    ?new Response("limited",{status:429,headers:{"Retry-After":"120"}}):new Response("ok");});
  await w.request(asset("cached.png"));
  assert.equal((await w.request(asset("limited.png"))).status,429);assert.equal(calls,2);
  const blocked=await Promise.all(Array.from({length:10},(_,i)=>w.request(asset(`new-${i}.png`))));
  assert.ok(blocked.every(response=>response.status===429));assert.equal(calls,2);
  assert.equal((await w.request(asset("cached.png"))).status,200);assert.equal(calls,2);
  assert.equal(w.messages.length,1);
  assert.ok(![...w.stores.values()].some(store=>store.has(asset("limited.png").url)),"429 must never be cached");
  w.advance(119000);assert.equal((await w.request(asset("limited.png"))).status,429);assert.equal(calls,2);
  w.advance(2000);assert.equal((await w.request(asset("limited.png"))).status,200);assert.equal(calls,3);
});

test("cold asset requests are queued with bounded concurrency",async()=>{
  let active=0,max=0;
  const w=worker(async()=>{active++;max=Math.max(max,active);await new Promise(resolve=>setTimeout(resolve,500));active--;return new Response("asset");});
  await Promise.all(Array.from({length:8},(_,i)=>w.request(asset(`cold-${i}.png`))));
  assert.ok(max<=4&&max>=2,`expected bounded parallelism, got ${max}`);
});

test("many icon URLs share one versioned pack request and preserve each asset body",async()=>{
  let calls=0;
  const entries=Object.fromEntries(Array.from({length:30},(_,i)=>[`${i}.png`,{type:"image/png",body:Buffer.from(`icon-${i}`).toString("base64")}]));
  const w=worker(async request=>{calls++;assert.equal(request.url,"https://qa.test/game/qa/icons-pack.json");return new Response(JSON.stringify(entries));},{icons:"icons-pack.json"});
  const results=await Promise.all(Array.from({length:30},(_,i)=>w.request(asset(`icons/${i}.png`)).then(r=>r.text())));
  assert.deepEqual(results,Array.from({length:30},(_,i)=>`icon-${i}`));assert.equal(calls,1);
});

test("QA map images share their assigned pack and missing packs fall back to original files", async()=>{
  const files = { "a/t1.png":"one.json", "a/t2.png":"one.json", "b/t1.png":"two.json" };
  const calls = [];
  const w = worker(async request => {
    const name = new URL(request.url).pathname.split("/").at(-1);
    calls.push(name);
    if(name === "one.json")return Response.json(Object.fromEntries(["a/t1.png","a/t2.png"].map(file=>
      [file,{type:"image/png",body:Buffer.from(file).toString("base64")}])));
    if(name === "two.json")return new Response("missing",{status:404});
    return new Response("original");
  },{ maps:files });
  const results = await Promise.all(Object.keys(files).map(file=>w.request(asset("maps/"+file)).then(r=>r.text())));
  assert.deepEqual(results,["a/t1.png","a/t2.png","original"]);
  assert.deepEqual(calls,["one.json","two.json","t1.png"]);
});

test("a limited document request can use the cached QA entry instead of a rate-limit error page",async()=>{
  const w=worker(async()=>new Response("limited",{status:429}));
  const request=new Request(scope);
  await (await w.caches.open(`qa-pages:${scope}:ro-shell-test`)).put(request,new Response("QA entry"));
  const response=await w.request(request);
  assert.equal(response.status,200);assert.equal(await response.text(),"QA entry");
  assert.equal(w.messages.length,1);
});

test("QA lets audio stream immediately without copying a whole range response into memory", async () => {
  let finish;
  const stream = new ReadableStream({start(controller) { finish = () => controller.close(); }});
  const w = worker(async () => new Response(stream, {status:206}));
  const request = new Request(asset("bgm/field.mp3"), {headers:{Range:"bytes=0-"}});
  let timer;
  try {
    const response = await Promise.race([w.request(request),new Promise((_,reject)=>{
      timer = setTimeout(()=>reject(Error("audio waited for the entire file")),800);
    })]);
    assert.equal(response.status,206);
    assert.equal(response.body,stream);
    assert.equal(w.stores.size,0);
  } finally { clearTimeout(timer); finish(); }
});

test("QA dispatches queued WASM and battle packs before pending cosmetic requests", async()=>{
  const order = [];
  const w=worker(async r=>{order.push(new URL(r.url).pathname);return new Response("valid")});
  // Start one transfer to enter the 125 ms gap between network starts.
  await w.request(asset("cards/1.png"));
  const pending=[w.request(asset("cards/2.png")),w.request(asset("cards/3.png"))];
  await new Promise(resolve=>setImmediate(resolve));
  pending.push(w.request(asset("packs/startup-abcd.bin")),w.request(new Request("https://qa.test/game/build/collision.wasm")));
  await Promise.all(pending);
  assert.deepEqual(order.slice(1,3),["/game/build/collision.wasm","/game/assets/packs/startup-abcd.bin"]);
  assert.equal(order.length,5);
});

test("the first QA icons do not download the entire catalogue", async()=>{
  const requests=[];
  const w=worker(async request=>{
    requests.push(request.url);
    return Response.json({"sm_bash.png":{type:"image/png",body:"YQ=="}});
  },{icons:{"sm_bash.png":"entry.json",default:"all.json"}});
  assert.equal(await (await w.request(asset("icons/sm_bash.png"))).text(),"a");
  assert.deepEqual(requests,[scope+"entry.json"]);
});

test("geometry takes the next dispatch slot, with no download timeout spent in the QA queue", async () => {
  const order=[], deadlines=[];
  const w = worker(async (request, opts)=>{
    order.push(new URL(request.url).pathname);
    assert.equal(opts.signal.aborted,false);
    return new Response("ok");
  }, {}, class extends AbortController {
    constructor(){super();deadlines.push(this.signal);}
  });
  await w.request(asset("cards/1.png"));
  const slow = w.request(asset("packs/entry-prontera_plaza-test.bin"));
  await new Promise(resolve=>setImmediate(resolve));
  const model = w.request(asset("maps/prontera_plaza/models.bin"));
  assert.equal(deadlines.length,1);
  await Promise.all([slow, model]);
  assert.equal(deadlines.length,3);
  assert.equal(order[1],"/game/assets/maps/prontera_plaza/models.bin");
});

test("the worker keeps a slow but progressing map download alive", async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  let stream,signal;
  const w=worker(async (_,opts)=>{
    signal=opts.signal;
    return new Response(new ReadableStream({start(output) {
      stream=output;
      signal.addEventListener("abort",()=>output.error(signal.reason),{once:true});
    }}));
  });
  const ready=w.request(asset("maps/test/models.bin"));
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  await settle();
  for(let i=0;i<4;i++){
    t.mock.timers.tick(50000);
    assert.equal(signal.aborted,false);
    stream.enqueue(Uint8Array.of(i));
    await settle();
  }
  stream.close();
  assert.deepEqual(new Uint8Array(await (await ready).arrayBuffer()),Uint8Array.of(0,1,2,3));
  t.mock.timers.tick(100000);
  assert.equal(signal.aborted,false);
});
