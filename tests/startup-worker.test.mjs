import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('normal worker installation bounds concurrent downloads and retains all offline shell files',async()=>{
 const files=Array.from({length:13},(_,i)=>['file-'+i+'.js',4]);
 const source=(await readFile(new URL('../ro-survivors-frontend-2026-12-02/sw.js',import.meta.url),'utf8')).replace("JSON.parse(atob('__PRECACHE__'))",JSON.stringify(files));
 const handlers={},stored=new Map();let active=0,max=0;
 const self={registration:{scope:'https://game.test/fork/'},addEventListener:(name,handler)=>{handlers[name]=handler;},clients:{matchAll:async()=>[]}};
 class BrowserRequest extends Request{constructor(input,options){super(new URL(input,self.registration.scope),options);}}
 vm.runInNewContext(source,{self,URL,Request:BrowserRequest,Response,Map,Date,Promise,AbortController,
   caches:{open:async()=>({put:async(file,response)=>stored.set(file,await response.text())})},
   fetch:async request=>{active++;max=Math.max(max,active);await new Promise(resolve=>setTimeout(resolve,2));active--;return new Response('code');},
 });
 let installed;handlers.install({waitUntil:promise=>{installed=promise;}});await installed;
 assert.equal(max,4);assert.equal(stored.size,files.length);for(const [file]of files)assert.equal(stored.get(file),'code');
});
