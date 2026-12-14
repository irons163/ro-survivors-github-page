// Optional accelerators for the character's first trip. All combat sheets,
// terrain, and original texture files remain authoritative.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, readdir, mkdir, rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// Stage picker MVPs (including locked stages), plus the first field's roster.
// Unlisted and modded monsters continue using the original sheet loader.
const portraitIds = [
  'mastering', 'golden_thief_bug', 'drake', 'kraken', 'eddga', 'moonlight',
  'high_orc', 'kobold_leader', 'goblin_king', 'osiris', 'orc_hero', 'baphomet',
  'dark_lord', 'doppelganger', 'timeholder', 'eclipse', 'toad', 'dragon_fly',
  'vocal', 'lunatic', 'fabre', 'drops', 'picky', 'roda_frog', 'condor',
  'savage_babe', 'creamy', 'hornet', 'mandragora', 'baby_desert_wolf', 'rocker', 'poring',
];

function lossless(file, crop = []) {
  return execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-m', '4', ...crop, file, '-o', '-'],
    { maxBuffer: 16 * 1024 * 1024 });
}

export async function buildEntryMedia(game) {
  const assets = path.join(game,'assets');
  const manifest = JSON.parse(await readFile(path.join(assets, 'manifest.json')));
  const out = path.join(assets, 'packs');
  await mkdir(out,{recursive:true});
  const keep = new Set();
  const data = { portraits: null, maps: {} };
  async function emit(type, entries) {
    const bytes = gzipSync(JSON.stringify(entries), { level: 9 });
    const sha256 = sha(bytes), name = `entry-${type}-${sha256.slice(0,16)}.bin`;
    await writeFile(path.join(out,name),bytes);
    keep.add(name);
    return {file:'packs/'+name, sha256, keys:Object.keys(entries)};
  }

  const portraits = {};
  for (const id of portraitIds) {
    const file = path.join(assets,manifest.sprites[id]);
    const { actions, frames, image } = JSON.parse(await readFile(file));
    const index = (actions.idle ?? Object.values(actions)[0]).dirs[0][0];
    const crop = frames[index].slice(0,4).map(String);
    portraits[id] = lossless(path.join(path.dirname(file),image),['-crop',...crop]).toString('base64');
  }
  data.portraits = await emit('faces',portraits);
  for (const id of ['prontera_plaza','prt_fild08']) {
    const dir = path.dirname(path.join(assets,manifest.maps[id]));
    const map = JSON.parse(await readFile(path.join(dir,'map.json')));
    const info = JSON.parse(await readFile(path.join(dir,map.models)));
    const files = [map.atlas,map.light,map.shadow,...info.textures,
      ...Array.from({length:info.water?.frames??0},(_,i)=>'water/w'+i+'.jpg')];
    const list = data.maps[id] = [];
    let size = 0, chunk = {};
    async function flush() {
      if (!size) return;
      list.push(await emit(id,chunk));
      size = 0; chunk = {};
    }
    let input = 0, output = 0;
    for (const file of new Set(files)) {
      const image = path.join(dir,file), source = await readFile(image);
      const webp = file.endsWith('.png') ? lossless(image) : null;
      const best = webp && webp.length < source.length ? webp : source;
      // Don't wrap a large original that the browser can request directly.
      if (source === best && source.length > 128 * 1024) continue;
      if (size + best.length > 380 * 1024) await flush();
      chunk[file] = (best === webp ? 'webp' : file.endsWith('.jpg') ? 'jpeg' : 'png') + ':' + best.toString('base64');
      size += best.length; input += source.length; output += best.length;
    }
    await flush();
    console.log(id, input, output, list.length);
  }
  for (const file of await readdir(out)) {
    if (/^entry-[a-z0-9_]+-[0-9a-f]{16}\.bin$/.test(file) && !keep.has(file)) await rm(path.join(out,file));
  }
  return data;
}
