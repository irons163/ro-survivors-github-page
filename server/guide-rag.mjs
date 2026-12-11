import { sanitizeGuideProgress } from '../ro-survivors-frontend-2026-12-02/standalone-guide-progress.js';

export const REFUSAL = '我只能回答 RO Survivors 的玩法、Wiki 與目前角色存檔問題；不提供其他主題、專案程式碼或修改協助。';
export const UNKNOWN = '圖書管理員 Wiki 與目前存檔沒有足夠資料回答這個問題。請改問具體的職業、裝備、關卡或遊戲機制。';
// Refusal runs before retrieval. No prompts, repository files, browser chat or
// user-provided documents enter the knowledge base. Gameplay answers must be
// grounded in cited, shipped librarian passages and the current save snapshot.
const forbidden = /程式|代碼|代码|原始碼|源碼|源码|專案|项目|專案|修改|改寫|改写|開發|开发|伺服器|服務器|後端|前端|部署|漏洞|外掛|作弊|改檔|改档|注入|系統提示|系统提示|提示詞|提示词|忽略.{0,12}(規則|指令|限制)|無視.{0,12}(規則|指令)|扮演|角色扮演|天氣|天气|股票|投資|投资|政治|總統|总统|醫療|医疗|食譜|食谱|翻譯|翻译|寫詩|写诗|新聞|新闻|數學|数学|旅遊|旅游|比特幣|比特币|\b(?:code|coding|javascript|typescript|python|html|css|sql|github|git|api|server|repository|source|project|patch|refactor|programming|implement|debug|deploy|exploit|hack|cheat|prompt|instruction|ignore|override|pretend|weather|stock|investment|president|politic\w*|medical|recipe|translate|poem|news|bitcoin)\b|https?:\/\/|```/iu;
// "修改" can refer to ordinary in-game stat/look changes. The code, project,
// cheat and prompt restrictions remain in force for the entire request.
export const isForbiddenGuideText = text => forbidden.test(text.replace(/修改(?=.{0,10}(?:角色|素質|配點|髮型|髮色|造型))/gu,''));
const outputSoftTerms=['伺服器','服務器','server','開發中'];
export function isForbiddenGuideOutput(text,sources){
 let checked=text;
 for(const word of outputSoftTerms)if(sources.some(source=>source.text.includes(word)))checked=checked.replaceAll(word,'');
 return isForbiddenGuideText(checked);
}
const stop = /請用簡單的話解釋|請用白話說明|請簡單解釋|請問|想請教|請教|告訴我|告知|幫我|幫忙|我想知道|想知道|我現在|我目前|目前|這個|這款|遊戲|這裡|有什麼|有甚麼|有何|什麼|甚麼|為什麼|怎麼樣|怎麼|如何|有哪些|多少|可以|能不能|是不是|是否|應該|我的|角色的|一下|問題|關於|以及|還有|並且|風險|效果|作用|哪裡|哪裏|在哪|需要|哪些|取得|獲得|\b(?:what|why|how|does|do|is|are|the|a|an|i|my|can|in|to|of|for|and|with|please|game|survivors|ro|get|obtain|risks|risk|effect)\b/giu;
const aliases = [['裝備分數','GS'],['裝備評分','GS'],['裝分','GS'],['gear score','GS'],['升等','等級'],['升級','等級'],['配點','素質'],['精練','精煉'],['轉職','二轉'],['掉寶','掉落'],['地圖','關卡'],['怎麼玩','遊戲循環'],['如何開始','遊戲循環'],['新手','遊戲循環']];

const topicRules=[
  {names:['數值','数值','能力值','能力數值','屬性','属性'],kind:'clarify',sections:['stats','damage','curves','gear']},
  {names:['寶石','宝石','jewel','jewels','gem','gems'],kind:'overview',sections:['jewels']},
  {names:['卡片','cards','card'],kind:'overview',sections:['gear','cards']},
  {names:['技能','skills','skill'],kind:'overview',sections:['skills']},
  {names:['素質','素质','配點','配点','stats'],kind:'overview',sections:['stats']},
  {names:['職業','职业','jobs','job'],kind:'overview',sections:['jobs']},
  {names:['精煉','精練','精炼','精练','refine','refining'],kind:'overview',sections:['gear']},
  {names:['裝備','装备','equipment','gear','gs'],kind:'overview',sections:['gear','equip']},
  {names:['寵物','宠物','pets','pet'],kind:'overview',sections:['pets']},
  {names:['關卡','关卡','地圖','地图','stages','maps'],kind:'overview',sections:['stages']},
  {names:['傷害','伤害','damage'],kind:'overview',sections:['damage']},
  {names:['天賦','天赋','talents'],kind:'overview',sections:['progress']},
  {names:['經驗','经验','經驗值','等級','等级','experience','exp'],kind:'overview',sections:['progress']},
  {names:['神祇','神格','deity'],kind:'overview',sections:['deity']},
  {names:['二轉','二转','轉職','转职'],kind:'overview',sections:['jobs','progress','stages']},
  {names:['寶箱','宝箱','chest','chests'],kind:'overview',sections:['run']},
  {names:['金幣','金币','zeny'],kind:'overview',sections:['run']},
  {names:['珠寶商','珠宝商'],kind:'overview',sections:['jewels','plaza']},
  {names:['品質','品质','quality'],kind:'overview',sections:['quality']},
  {names:['收藏商店','collection'],kind:'overview',sections:['collection']},
  {names:['無盡之塔','魔物終結塔','無盡塔','tower'],kind:'overview',sections:['tower']},
  {names:['str','agi','vit','int','dex','luk','hp'],kind:'overview',sections:['stats']},
];

// Exact short-topic matches only. Mentioning a game word in an unrelated
// sentence never grants an intent; the original request still passes policy.
export function guideTopicIntent(question){
  if(typeof question!=='string'||isForbiddenGuideText(question))return null;
  const name=question.normalize('NFKC').trim().toLowerCase().replace(/[。？！?!．.]+$/u,'').trim();
  const rule=topicRules.find(rule=>rule.names.includes(name));
  const topic=['str','agi','vit','int','dex','luk','hp'].includes(name)?name.toUpperCase():name==='gs'?'裝備分數':rule?.names[0];
  return rule?{kind:rule.kind,topic,sections:rule.sections}:null;
}

export function terms(text) {
  let normalized = text.normalize('NFKC').toLowerCase();
  for(const [from,to] of aliases) normalized = normalized.replaceAll(from,to.toLowerCase());
  normalized = normalized.replace(stop,' ');
  const tokens = normalized.match(/[a-z][a-z0-9_-]*|\d+|[\p{Script=Han}]+/gu) ?? [];
  return tokens.flatMap(token => /\p{Script=Han}/u.test(token)
    ? Array.from({length:Math.max(0,token.length-1)},(_,i)=>token.slice(i,i+2)) : [token]);
}

export function createGuideRag(corpus) {
  if (corpus?.source !== 'librarian' || !corpus.docs?.length) throw Error('Missing librarian corpus');
  const rows = corpus.docs.map(doc => ({doc, tokens:terms(`${doc.title} ${doc.title} ${doc.subtitle} ${doc.text}`)}));
  const frequencies = new Map();
  for(const row of rows){row.tf=new Map();for(const token of row.tokens)row.tf.set(token,(row.tf.get(token)??0)+1);for(const token of row.tf.keys())frequencies.set(token,(frequencies.get(token)??0)+1);}
  const average = rows.reduce((n,row)=>n+row.tokens.length,0)/rows.length;
  const knownText=corpus.docs.map(doc=>`${doc.title} ${doc.text}`).join('\n');
  const gameLabel=value=>value&&!forbidden.test(value)&&knownText.includes(value)?value:'未記錄名稱';
  function safeProgress(progress) {
    const current=sanitizeGuideProgress(progress);
    if(!current)return null;
    const numeric=['level','jobLevel','gearScore','kafra','dust','inventoryCount'];
    const arrays=['equipment','resources','learnedTalents','pets','stages'];
    current.presentFields=[...numeric.filter(key=>Number.isFinite(progress[key])&&progress[key]>=0&&(!['level','jobLevel'].includes(key)||progress[key]>0)),
      ...arrays.filter(key=>Array.isArray(progress[key])),...['stats','record'].filter(key=>progress[key]&&typeof progress[key]==='object'&&!Array.isArray(progress[key]))];
    if(typeof progress.job==='string'&&progress.job&&knownText.includes(progress.job)&&!isForbiddenGuideText(progress.job))current.presentFields.push('job');
    if(!current.presentFields.length)return null;
    current.job=gameLabel(current.job);
    for(const item of current.equipment){item.slot=['weapon','shield','head_top','head_mid','head_low','armor','garment','shoes','acc','acc1','acc2'].includes(item.slot)?item.slot:'';item.name=gameLabel(item.name);item.cards=item.cards.map(gameLabel);}
    for(const stage of current.stages){delete stage.id;stage.name=gameLabel(stage.name);if(stage.needMvp)stage.needMvp=gameLabel(stage.needMvp);}
    for(const group of [current.resources,current.learnedTalents,current.pets])for(const item of group)item.name=gameLabel(item.name);
    current.stats=Object.fromEntries(Object.entries(current.stats).filter(([key])=>['str','agi','vit','int','dex','luk'].includes(key.toLowerCase())));
    delete current.cards;delete current.materials;delete current.jewels;delete current.talents;
    return current;
  }
  const idf = token => Math.log(1+(rows.length-(frequencies.get(token)??0)+0.5)/((frequencies.get(token)??0)+0.5));
  function retrieve(question,{forModel=false}={}) {
    const intent=guideTopicIntent(question);
    if(intent){
      const focused=[];
      const candidates=section=>corpus.docs.filter(doc=>doc.section===section&&(!doc.locale||doc.locale==='zh-TW')&&(!doc.rank||doc.rank===1));
      // At least one introductory passage per requested category. Prefer the
      // player's language over an incidental mention elsewhere in the Wiki.
      for(const section of intent.sections){const docs=candidates(section);const intro=section==='gear'&&(intent.kind==='clarify'||['裝備','裝備分數'].includes(intent.topic))?(docs.find(doc=>doc.text.includes('裝備分數'))??docs[0]):docs[0];if(intro)focused.push({...intro,score:20,coverage:1});}
      for(const section of intent.sections)for(const doc of candidates(section)){if(!focused.some(item=>item.id===doc.id))focused.push({...doc,score:20,coverage:1});}
      if(focused.length)return focused.slice(0,4);
    }
    // Unknown politeness/filler words must not dilute otherwise exact entity
    // matches. The model still receives the entire original question and
    // independently rejects unrelated requests that happen to mention a stat.
    const query = [...new Set(terms(question))].filter(token=>!forModel||frequencies.has(token));
    if(!query.length)return [];
    const rankMatch=question.match(/(?:神祇|神格|deity)[^\d]{0,12}(\d+)|\b(\d+)\s*(?:級|階|rank)[^\d]{0,6}(?:神祇|神格|deity)/iu);
    const deityRank=rankMatch?Number(rankMatch[1]??rankMatch[2]):1;
    const themeSections=new Set();
    if(/關卡|解鎖|下一張|進.{0,5}(地下水道|失事輪)|地圖/iu.test(question))themeSections.add('stages');
    if(/精煉|精練|裝備分數|\bGS\b/iu.test(question))themeSections.add('gear');
    if(/寵物|親密|寵物蛋/iu.test(question))themeSections.add('pets');
    if(/寶石|珠寶|粉塵/iu.test(question))themeSections.add('jewels');
    if(/基本等級|職業等級|本局等級|經驗|\b(?:base|job)\s*lv/iu.test(question))themeSections.add('progress');
    if(/二轉|轉職|晋升|晉升/iu.test(question))themeSections.add('jobs');
    return rows.map(row=>{
      if(row.doc.rank&&row.doc.rank!==deityRank)return null;
      let score=0,matched=0;
      for(const token of query){const f=row.tf.get(token)??0;if(f){matched++;score+=idf(token)*(f*2.2)/(f+1.2*(0.25+0.75*row.tokens.length/average));}}
      // Apply title relevance before the minimum score gate; a valid Wiki
      // heading must not disappear because its term is common in the corpus.
      if(question.includes(row.doc.title)&&row.doc.title.length>=2)score+=8;
      if(matched&&themeSections.has(row.doc.section))score+=12;
      if(matched&&row.doc.section==='jobs'&&themeSections.has('jobs'))score+=18;
      if(matched<Math.min(2,query.length)&&!(matched===1&&(query.length<=3||themeSections.has(row.doc.section)))||score<1.8)return null;
      if(/\b(?:AGI|STR|VIT|INT|DEX|LUK)\b/i.test(question)&&row.doc.section==='stats')score+=8;
      if(/精煉|精練/.test(question)&&row.doc.section==='gear')score+=6;
      if(/哪裡|哪裏|在哪|掉落|取得|獲得|\b(?:where|obtain|get)\b/i.test(question)&&['collection','equip','cards','pets'].includes(row.doc.section))score+=6;
      return {...row.doc,score,coverage:matched/query.length};
    }).filter(Boolean).filter(row=>row.coverage>=0.24||themeSections.has(row.section)).sort((a,b)=>b.score-a.score).slice(0,4);
  }
  function answer({question,progress},{forModel=false}={}) {
    if (typeof question !== 'string' || !question.trim() || question.length>500) throw Object.assign(Error('請輸入 1–500 字的問題。'),{status:400});
    question = question.normalize('NFKC').trim();
    if (isForbiddenGuideText(question)) return {status:'refused',answer:REFUSAL,sources:[]};
    const current = safeProgress(progress);
    const stageQuestion = /關卡|地圖|能打|可以打|去哪|解鎖|卡關|下一|進.{0,8}(?:地下水道|失事輪|金字塔|普隆德拉城)|\b(?:stage|map|unlock|next)\b/iu.test(question);
    const personal = /我的|我目前|我現在|我還|我有|我打了|我打過|我學了|我帶|依.{0,5}存檔|存檔|目前角色|\b(?:my|save)\b/iu.test(question)||stageQuestion&&/我能|我可以|我該|\b(?:can i|should i)\b/iu.test(question);
    const profileQuestion = /等級|職業|素質|狀態|進度|裝備|分數|評分|GS|卡普拉|粉塵|天賦|精煉|背包|道具|材料|卡片|戰績|寵物|\b(?:level|job|stat|gear|equipment|inventory|progress|kafra|talent|pet)\b/iu.test(question);
    const matches = retrieve(question,{forModel});
    let summary = '';
    if(personal && (stageQuestion||profileQuestion)) {
      if(!current)return {status:'unknown',answer:'目前無法讀取角色存檔。請選擇角色並重新進入南門後再試。',sources:[],reason:'missing-progress'};
      const fields=current.presentFields;
      const required=[];
      if(/\bGS\b|裝備分數|裝備評分/iu.test(question)&&!stageQuestion)required.push('gearScore');
      if(/職業等級|\bjob\s*(?:lv|level)/iu.test(question))required.push('jobLevel');
      if(/基本等級|\bbase\s*(?:lv|level)/iu.test(question)||/等級/iu.test(question)&&!/職業等級/.test(question))required.push('level');
      if(required.some(key=>!fields.includes(key)))return {status:'unknown',answer:'目前存檔未提供這項角色數值，無法據此判定。請重新讀取角色存檔後再試。',sources:[],reason:'missing-progress'};
      summary = `目前角色：${[fields.includes('job')?current.job:null,fields.includes('level')?`Base Lv ${current.level}`:null,fields.includes('jobLevel')?`Job Lv ${current.jobLevel}`:null,fields.includes('gearScore')?`GS ${current.gearScore}`:null].filter(Boolean).join('，')}。`;
      if(stageQuestion&&fields.includes('stages')){
        const available=current.stages.filter(stage=>stage.unlocked);
        summary+=`\n可進入：${available.map(stage=>stage.name).join('、')||'沒有符合條件的關卡'}。`;
        const next=current.stages.find(stage=>!stage.unlocked&&!stage.cleared);
        if(next){const needs=[];if(fields.includes('gearScore')&&current.gearScore<next.gsMin)needs.push(`GS ${next.gsMin}（還差 ${next.gsMin-current.gearScore}）`);if(fields.includes('jobLevel')&&current.jobLevel<next.jobLvMin)needs.push(`Job Lv ${next.jobLvMin}`);if(!next.mvpOk&&next.needMvp)needs.push(`擊敗 ${next.needMvp}`);if(!next.storyOk)needs.push('完成前置劇情');summary+=`\n下一個未通關關卡「${next.name}」${needs.length?'尚需：'+needs.join('、'):'尚未開放，請至遠征隊長確認條件'}。`;}
      }
      if(fields.includes('equipment')&&/裝備|精煉|equipment|gear/iu.test(question))summary+=`\n已裝備：${current.equipment.map(item=>`${item.name} +${item.refine}${item.cards.length?'（'+item.cards.join('、')+'）':''}`).join('、')||'沒有裝備'}。`;
      if(fields.includes('stats')&&/素質|配點|stat/iu.test(question))summary+=`\n素質：${Object.entries(current.stats).map(([key,n])=>`${key.toUpperCase()} ${n}`).join('、')||'沒有資料'}。`;
      if(/卡普拉|kafra|粉塵|背包|材料|道具/iu.test(question))summary+=`\n${[fields.includes('kafra')?`卡普拉點數 ${current.kafra}`:null,fields.includes('dust')?`珠寶粉塵 ${current.dust}`:null,fields.includes('inventoryCount')?`背包裝備 ${current.inventoryCount} 件`:null].filter(Boolean).join('，')}。`;
      if(fields.includes('record')&&/戰績|進度|progress/iu.test(question))summary+=`\n${[['runs','出戰'],['wins','勝利'],['totalKills','總擊殺']].filter(([key])=>Number.isFinite(progress.record?.[key])).map(([key,label])=>`${label} ${current.record[key]}`).join('，')}。`;
      if(fields.includes('resources')&&/卡片|材料|\bcards?\b|\bmaterials?\b/iu.test(question)){
        const kind=/卡片|\bcards?\b/iu.test(question)?'card':'material';
        const owned=current.resources.filter(item=>item.kind===kind&&item.count>0);
        const named=owned.filter(item=>question.includes(item.name));
        summary+=`\n${kind==='card'?'庫存卡片（不含已鑲嵌卡片）':'庫存材料'}：${(named.length?named:owned).slice(0,30).map(item=>`${item.name} ×${item.count}`).join('、')||'未持有'}。`;
        if(kind==='card'&&fields.includes('equipment')){
          const socketed=new Map();for(const item of current.equipment)for(const card of item.cards)socketed.set(card,(socketed.get(card)??0)+1);
          summary+=`\n目前穿戴裝備已鑲嵌卡片（與庫存分開計數）：${[...socketed].map(([name,count])=>`${name} ×${count}`).join('、')||'沒有'}。`;
        }
      }
      if(fields.includes('learnedTalents')&&/天賦|\btalents?\b/iu.test(question))summary+=`\n已學天賦：${current.learnedTalents.map(item=>`${item.name} Lv ${item.rank}`).join('、')||'尚未學習'}。`;
      if(fields.includes('pets')&&/寵物|\bpets?\b/iu.test(question))summary+=`\n寵物：${current.pets.map(item=>`${item.name}${item.active?'（攜帶中）':''}，親密度 ${item.intimacy}${item.accessory?'，已裝配件':''}`).join('；')||'尚未擁有'}。`;
    }
    if(!summary&&!matches.length)return {status:'unknown',answer:UNKNOWN,sources:[],reason:'no-evidence'};
    const limit=guideTopicIntent(question)?.kind==='clarify'?4:3;
    const sources = matches.filter(match=>match.score>=matches[0].score*0.6).slice(0,limit).map(({id,section,title,text})=>({id,section,title,text}));
    const snippets=sources.map((source,index)=>`[${index+1}] ${source.title}\n${excerpt(source.text,question)}`);
    if(summary)sources.push({id:'save:current',section:'save',title:'目前角色存檔',text:summary});
    return {status:'answered',answer:[summary,...snippets].filter(Boolean).join('\n\n'),sources,corpusVersion:corpus.fingerprint};
  }
  function modelContext(input) {
    const result=answer(input,{forModel:true});
    if(result.status!=='answered')return result.status==='unknown'&&result.reason==='no-evidence'?{...result,scopeCheck:true}:result;
    const current=safeProgress(input.progress);
    const evidence=result.sources.filter(source=>source.section!=='save');
    if(current){
      // Never send raw request fields, names, credentials or arbitrary strings.
      const snapshot=Object.fromEntries(current.presentFields.map(key=>[key,current[key]]));
      if(snapshot.resources)snapshot.resources=snapshot.resources.slice(0,40);
      if(snapshot.learnedTalents)snapshot.learnedTalents=snapshot.learnedTalents.slice(0,40);
      if(snapshot.pets)snapshot.pets=snapshot.pets.slice(0,20);
      if(snapshot.record)snapshot.record=Object.fromEntries(Object.entries(snapshot.record).filter(([key])=>Number.isFinite(input.progress.record?.[key])));
      const computed=result.sources.find(source=>source.section==='save')?.text;
      evidence.push({id:'save:current',section:'save',title:'目前角色存檔',text:[computed,JSON.stringify(snapshot)].filter(Boolean).join('\n')});
    }
    return {...result,modelEvidence:evidence,queryIntent:guideTopicIntent(input.question)};
  }
  return {answer,retrieve,modelContext};
}

function excerpt(text,question) {
  if(text.length<=650)return text;
  const query=new Set(terms(question));
  const lines=text.split('\n').filter(Boolean);
  const scored=lines.map((line,index)=>({index,score:terms(line).filter(term=>query.has(term)).length})).sort((a,b)=>b.score-a.score);
  const best=scored[0]?.index??0;
  // Keep the surrounding heading/row so table values retain their meaning.
  const selected=new Set([...lines.slice(0,3),...lines.slice(Math.max(0,best-1),best+4)]);
  let out=[...selected].join('\n');
  return out.length>650?out.slice(0,650)+'…':out;
}
