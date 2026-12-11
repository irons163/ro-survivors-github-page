import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startupEntries,digest} from '../scripts/build-startup-packs.mjs';
import {loadStartupAssets} from '../ro-survivors-frontend-2026-12-02/standalone-startup-assets.js';

test('shipped startup packs preserve every required PNG byte and sprite/animation definition',async()=>{
 const assets=new URL('../ro-survivors-frontend-2026-12-02/assets/',import.meta.url);
 const {manifest,entries}=await startupEntries(),index=JSON.parse(await readFile(new URL('startup-packs.json',assets))),actual=new Map();
 assert.equal(index.manifestHash,digest(JSON.stringify(manifest)),'Run npm run build:startup after editing manifest or assets');
 for(const pack of index.packs){const body=await readFile(new URL(pack.file,assets),'utf8');assert.ok(Buffer.byteLength(body)<=256000,'large packets exceed the slow-network transfer budget');assert.equal(digest(body),pack.sha256);for(const pair of Object.entries(JSON.parse(body))){assert.ok(!actual.has(pair[0]));actual.set(...pair);}}
 assert.equal(actual.size,entries.length);assert.equal(actual.size,index.entries);assert.ok(index.packs.length<=32);
 for(const [file,value]of entries){assert.deepEqual(actual.get(file),value,file);if(value.base64)assert.deepEqual(Buffer.from(value.base64,'base64'),await readFile(new URL(file,assets)),file);}
});

test('loader bounds pack concurrency and supplies PNGs/metadata without original-file requests',async()=>{
 const manifest={sprites:{npc:'sprites/npc.json'}},payloads=Array.from({length:6},(_,i)=>JSON.stringify({['icons/'+i+'.png']:{type:'image/png',base64:'cGl4ZWw='},['sprites/'+i+'.json']:{json:{frames:[i]}}}));
 const packs=payloads.map((body,i)=>({file:`packs/startup-${String(i).padStart(16,'0')}.json`,sha256:digest(body)}));
 let active=0,max=0;const calls=[];
 const loader=await loadStartupAssets(manifest,{base:'https://game.test/fork/',maxConcurrent:2,fetcher:async url=>{
  calls.push(String(url));if(String(url).endsWith('startup-packs.json'))return Response.json({version:1,manifestHash:digest(JSON.stringify(manifest)),entries:12,packs});
  const i=packs.findIndex(p=>String(url).endsWith(p.file));assert.ok(i>=0);active++;max=Math.max(max,active);await new Promise(resolve=>setTimeout(resolve,3));active--;return new Response(payloads[i]);
 }});
 assert.equal(max,2);assert.equal(loader.packed,12);assert.equal(calls.length,7);
 assert.equal(loader.image('assets/icons/2.png'),'data:image/png;base64,cGl4ZWw=');assert.deepEqual(await loader.json('assets/sprites/2.json'),{frames:[2]});assert.equal(calls.length,7);
 assert.equal(loader.image('assets/maps/other.png'),'assets/maps/other.png');
});

test('stale, corrupt or missing packs fall back to original URLs without using unverified data',async()=>{
 const warn=console.warn;console.warn=()=>{};
 try{for(const mode of ['stale','corrupt','offline']){
  const manifest={icons:{}},body=JSON.stringify({'icons/a.png':{type:'image/png',base64:'cA=='}});
  const loader=await loadStartupAssets(manifest,{base:'https://game.test/game/',fetcher:async url=>{
    if(String(url).endsWith('startup-packs.json')){if(mode==='offline')throw Error('offline');return Response.json({version:1,manifestHash:mode==='stale'?'old':digest(JSON.stringify(manifest)),entries:1,packs:[{file:'packs/startup-1234567890abcdef.json',sha256:mode==='corrupt'?'wrong':digest(body)}]});}
    if(String(url).includes('/packs/'))return new Response(body);
    assert.ok(String(url).endsWith('/sprites/a.json'));return Response.json({original:true});
  }});
  assert.equal(loader.packed,0);assert.equal(loader.image('assets/icons/a.png'),'assets/icons/a.png');assert.deepEqual(await loader.json('assets/sprites/a.json'),{original:true});
 }}finally{console.warn=warn;}
});

test('one failed or unsafe pack preserves verified packs and later workers continue',async()=>{
 const warn=console.warn;console.warn=()=>{};
 try{for(const failure of ['offline','unsafe']){
  const manifest={icons:{}},bodies=[JSON.stringify({'icons/good.png':{type:'image/png',base64:'cA=='}}),JSON.stringify({'icons/bad.png':{type:'image/png',base64:'YmFk'},'../unsafe.json':{json:{unsafe:true}}}),JSON.stringify({'sprites/last.json':{json:{frames:[3]}}})];
  const packs=bodies.map((body,i)=>({file:`packs/startup-${String(i).padStart(16,'0')}.json`,sha256:digest(body)})),calls=[];
  const loader=await loadStartupAssets(manifest,{base:'https://game.test/',maxConcurrent:1,fetcher:async url=>{
   calls.push(String(url));if(String(url).endsWith('startup-packs.json'))return Response.json({version:1,manifestHash:digest(JSON.stringify(manifest)),entries:4,packs});
   const i=packs.findIndex(p=>String(url).endsWith(p.file));if(i===1&&failure==='offline')return new Response('unavailable',{status:503});if(i>=0)return new Response(bodies[i]);return Response.json({original:true});
  }});
  assert.equal(loader.packed,2);assert.equal(loader.image('assets/icons/good.png'),'data:image/png;base64,cA==');assert.equal(loader.image('assets/icons/bad.png'),'assets/icons/bad.png');assert.deepEqual(await loader.json('assets/sprites/last.json'),{frames:[3]});assert.equal(calls.length,4,'one unavailable pack cannot stop the queue or re-fetch good files');
 }}finally{console.warn=warn;}
});
