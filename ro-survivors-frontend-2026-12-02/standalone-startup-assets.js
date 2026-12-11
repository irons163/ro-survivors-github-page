// Fetch a few content-addressed startup packs instead of thousands of tiny
// requests. Original files remain the fallback and the URL used by the UI.
// No global fetch/Image override: maps, audio, APIs and saves stay independent.
export async function loadStartupAssets(manifest,{base=document.baseURI,fetcher=fetch,maxConcurrent=4,timeout=30000}={}){
 const assets=new URL('assets/',base),entries=new Map();
 const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
 const get=async url=>{const response=await fetcher(url,{signal:AbortSignal.timeout(timeout)});if(!response.ok)throw Error('Startup asset HTTP '+response.status);return response;};
 try{
   const index=await(await get(new URL('startup-packs.json',assets))).json();
   if(index.version!==1||index.manifestHash!==await hash(JSON.stringify(manifest))||!Array.isArray(index.packs)||index.packs.length>32)throw Error('Startup pack manifest mismatch');
   let next=0,failed=0;const loaded=new Map();
   await Promise.all(Array.from({length:Math.min(maxConcurrent,index.packs.length)},async()=>{
     while(next<index.packs.length){const pack=index.packs[next++];try{if(!/^packs\/startup-[a-f0-9]{16}\.json$/.test(pack.file))throw Error('Invalid startup pack');
       const body=await(await get(new URL(pack.file,assets))).text();if(await hash(body)!==pack.sha256)throw Error('Startup pack content mismatch');
       const batch=Object.entries(JSON.parse(body)).map(([file,entry])=>{const url=new URL(file,assets).href;if(file.includes('..')||file.startsWith('/')||loaded.has(url))throw Error('Invalid startup entry');return [url,entry];});
       for(const [url,entry]of batch)loaded.set(url,entry);
     }catch{failed++;}
     }
   }));
   if(!Number.isInteger(index.entries)||loaded.size>index.entries)throw Error('Invalid startup pack count');
   if(failed||loaded.size<index.entries)console.warn('[startup assets] Keeping verified packs; unavailable files use original URLs:',failed);
   for(const [url,entry]of loaded)entries.set(url,entry);
 }catch(error){console.warn('[startup assets] Using bounded original-file downloads:',error.name);}
 const entry=url=>entries.get(new URL(url,base).href);
 return {
   image:url=>{const value=entry(url);return value?.type==='image/png'&&typeof value.base64==='string'?`data:image/png;base64,${value.base64}`:url;},
   json:async url=>{const value=entry(url);return value&&Object.hasOwn(value,'json')?value.json:(await get(new URL(url,base))).json();},
   packed:entries.size,
 };
}
