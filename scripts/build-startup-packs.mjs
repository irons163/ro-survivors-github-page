import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const digest=body=>createHash('sha256').update(body).digest('hex');
const game=new URL('../ro-survivors-frontend-2026-12-02/',import.meta.url);
export async function startupEntries(root=fileURLToPath(game)){
 const assets=path.join(root,'assets'),manifest=JSON.parse(await readFile(path.join(assets,'manifest.json'),'utf8'));
 const images=new Set([...Object.values(manifest.icons),...Object.values(manifest.items??{}).map(item=>item.icon),...Object.values(manifest.fxTextures??{})]);
 const jsons=new Set([...Object.values(manifest.sprites),...Object.values(manifest.str??{})]);
 for(const [id,file]of Object.entries(manifest.sprites))if(/^(ui|npc|chest)_/.test(id)){
   const sprite=JSON.parse(await readFile(path.join(assets,file),'utf8'));images.add(path.posix.join(path.posix.dirname(file),sprite.image));
 }
 const entries=[];
 for(const file of [...new Set([...images,...jsons])].sort()){
   if(path.isAbsolute(file)||file.split('/').includes('..'))throw Error('Unsafe startup asset path');
   const body=await readFile(path.join(assets,file));
   entries.push([file,jsons.has(file)?{json:JSON.parse(body)}:{type:'image/png',base64:body.toString('base64')}]);
 }
 return {manifest,entries};
}
export async function buildStartupPacks(root=fileURLToPath(game)){
 const {manifest,entries}=await startupEntries(root),packs=[];let batch={},bytes=0;
 const flush=()=>{if(!Object.keys(batch).length)return;const body=JSON.stringify(batch),hash=digest(body),file=`packs/startup-${hash.slice(0,16)}.json`;packs.push({file,sha256:hash,body});batch={};bytes=0;};
 for(const [file,entry]of entries){const size=Buffer.byteLength(JSON.stringify([file,entry]));if(bytes+size>250000)flush();batch[file]=entry;bytes+=size;}flush();
 const assets=path.join(root,'assets'),directory=path.join(assets,'packs');await mkdir(directory,{recursive:true});
 for(const pack of packs)await writeFile(path.join(assets,pack.file),pack.body);
 const index={version:1,manifestHash:digest(JSON.stringify(manifest)),entries:entries.length,packs:packs.map(({file,sha256})=>({file,sha256}))};
 await writeFile(path.join(assets,'startup-packs.json'),JSON.stringify(index,null,2)+'\n');
 const keep=new Set(packs.map(pack=>path.basename(pack.file)));for(const file of await readdir(directory))if(/^startup-[a-f0-9]{16}\.json$/.test(file)&&!keep.has(file))await rm(path.join(directory,file));
 console.log(`Startup assets: ${entries.length} files in ${packs.length} versioned packs (${(packs.reduce((n,p)=>n+p.body.length,0)/1e6).toFixed(2)} MB)`);
 return index;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await buildStartupPacks();
