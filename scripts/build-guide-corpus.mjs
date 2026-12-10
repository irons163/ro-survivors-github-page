import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export const corpusInputs = ['ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js',
  'ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js',
  'ro-survivors-frontend-2026-12-02/standalone-content.js', 'scripts/build-guide-corpus.mjs'];
export async function corpusFingerprint() {
  const hash = createHash('sha256'),files=new Map();
  async function visit(file) {
    if(files.has(file))return;
    const source=await readFile(new URL(file,root),'utf8');files.set(file,source);
    if(!file.startsWith('ro-survivors-frontend-2026-12-02/'))return;
    const imports=[...source.matchAll(/\b(?:import|export)\s*(?:[^;'"`]*?\bfrom\s*)?['"](\.{1,2}\/[^'"\n]+)['"]/g),
      ...source.matchAll(/\bimport\s*\(\s*['"](\.{1,2}\/[^'"\n]+)['"]\s*\)/g)];
    for(const match of imports){const url=new URL(match[1],new URL(file,root));if(url.pathname.endsWith('.js'))await visit(fileURLToPath(url).slice(fileURLToPath(root).length));}
  }
  for(const file of corpusInputs)await visit(file);
  for(const file of [...files.keys()].sort())hash.update(file).update(files.get(file));
  return hash.digest('hex');
}

async function build() {
  const server = spawn('python3', ['serve_local.py', '--no-browser', '--port', '0'], {cwd:fileURLToPath(root), stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const url = await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('Game server startup timed out')),10000);
      let output = '';
      server.stdout.on('data', chunk => { output += chunk; const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//); if(match){clearTimeout(timer);resolve(match[0]);} });
      server.once('error',reject);
    });
    const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    browser = await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:['--enable-unsafe-swiftshader']});
    const docs = [];
    for (const locale of ['zh-TW','en']) {
    const page = await browser.newPage({locale, serviceWorkers:'block'});
    await page.addInitScript(lang => localStorage.setItem('ro-survivors:settings',JSON.stringify({lang,muted:true})),locale);
    // Wiki generation needs the game's definitions, not network accounts/chat.
    await page.route('https://**', route => route.abort());
    await page.goto(url);
    await page.waitForFunction(() => !document.querySelector('#sp-play').disabled, null, {timeout:120000});
    const localized = await page.evaluate(async () => {
      const entry = document.querySelector('script[type="module"][src*="/main-"]').src;
      const {librarianWikiSections} = await import(entry);
      const result = [];
      for (const section of librarianWikiSections()) {
        const holder = document.createElement('div'); holder.innerHTML = section.html;
        holder.querySelectorAll('script,style,input,select').forEach(node => node.remove());
        // Keep table rows and paragraph boundaries. Every chunk retains the
        // enclosing section name; long sections are never silently truncated.
        holder.querySelectorAll('br').forEach(node => node.replaceWith('\n'));
        holder.querySelectorAll('b,strong,small,span').forEach(node => node.append(' '));
        holder.querySelectorAll('td,th').forEach(node => node.append(' | '));
        holder.querySelectorAll('p,li,tr,h1,h2,h3,h4,summary,div').forEach(node => node.append('\n'));
        const lines = holder.textContent.split('\n').map(line=>line.replace(/\s+/g,' ').trim()).filter(Boolean);
        let text = '', index = 0;
        const intro=lines.slice(0,3).join('\n');
        const push = () => { if(text.trim())result.push({id:`${section.id}:${index}`,section:section.section,title:section.title,subtitle:section.subtitle,rank:section.rank,text:(index++?intro+'\n':'')+text.trim()});text=''; };
        for (const line of lines) {
          if(text.length+line.length>1000)push();
          for(let offset=0;offset<line.length;offset+=1000){text+=line.slice(offset,offset+1000)+'\n';if(text.length>=1000)push();}
        }
        push();
      }
      return result;
    });
    docs.push(...localized.map(doc=>({...doc,id:`${locale}:${doc.id}`,locale})));
    await page.close();
    }
    if (docs.length < 30 || !docs.some(doc => doc.title.includes('怎麼玩'))) throw Error('Incomplete or incorrectly localized librarian corpus');
    const corpus = {version:1,source:'librarian',fingerprint:await corpusFingerprint(),sections:[...new Set(docs.map(doc=>doc.section))],docs};
    await writeFile(new URL('server/guide-corpus.json',root),JSON.stringify(corpus,null,2)+'\n');
    console.log(`Librarian corpus: ${corpus.sections.length} sections, ${docs.length} passages`);
  } finally { await browser?.close(); server.kill('SIGTERM'); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await build();
