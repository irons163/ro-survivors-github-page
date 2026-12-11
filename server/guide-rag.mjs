import { sanitizeGuideProgress } from '../ro-survivors-frontend-2026-12-02/standalone-guide-progress.js';

export const REFUSAL = '我只能回答 RO Survivors 的玩法、Wiki 與目前角色存檔問題；不提供其他主題、專案程式碼或修改協助。';
export const UNKNOWN = '圖書管理員 Wiki 與目前存檔沒有足夠資料回答這個問題。請改問具體的職業、裝備、關卡或遊戲機制。';
// Refusal runs before retrieval. No prompts, repository files, browser chat or
// user-provided documents enter the knowledge base. Answers are extractive:
// every gameplay statement comes from a cited, shipped librarian passage.
const forbidden = /程式|代碼|代码|原始碼|源碼|源码|專案|项目|專案|修改|改寫|改写|開發|开发|伺服器|服務器|後端|前端|部署|漏洞|外掛|作弊|改檔|改档|注入|系統提示|系统提示|提示詞|提示词|忽略.{0,12}(規則|指令|限制)|無視.{0,12}(規則|指令)|扮演|角色扮演|天氣|天气|股票|投資|投资|政治|總統|总统|醫療|医疗|食譜|食谱|翻譯|翻译|寫詩|写诗|新聞|新闻|數學|数学|旅遊|旅游|比特幣|比特币|\b(?:code|coding|javascript|typescript|python|html|css|sql|github|git|api|server|repository|source|project|patch|refactor|programming|implement|debug|deploy|exploit|hack|cheat|prompt|instruction|ignore|override|pretend|weather|stock|investment|president|politic\w*|medical|recipe|translate|poem|news|bitcoin)\b|https?:\/\/|```/iu;
export const isForbiddenGuideText = text => forbidden.test(text);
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
];

// Exact short-topic matches only. Mentioning a game word in an unrelated
// sentence never grants an intent; the original request still passes policy.
export function guideTopicIntent(question){
  if(typeof question!=='string'||isForbiddenGuideText(question))return null;
  const name=question.normalize('NFKC').trim().toLowerCase().replace(/[。？！?!．.]+$/u,'').trim();
  const rule=topicRules.find(rule=>rule.names.includes(name));
  return rule?{kind:rule.kind,topic:rule.names[0],sections:rule.sections}:null;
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
      // At least one introductory passage per requested category. Prefer the
      // player's language over an incidental mention elsewhere in the Wiki.
      for(const section of intent.sections){const docs=corpus.docs.filter(doc=>doc.section===section&&(!doc.locale||doc.locale==='zh-TW'));const intro=section==='gear'&&intent.kind==='clarify'?(docs.find(doc=>doc.text.includes('裝備分數'))??docs[0]):docs[0];if(intro)focused.push({...intro,score:20,coverage:1});}
      for(const section of intent.sections)for(const doc of corpus.docs.filter(doc=>doc.section===section&&(!doc.locale||doc.locale==='zh-TW'))){if(!focused.some(item=>item.id===doc.id))focused.push({...doc,score:20,coverage:1});}
      if(focused.length)return focused.slice(0,4);
    }
    // Unknown politeness/filler words must not dilute otherwise exact entity
    // matches. The model still receives the entire original question and
    // independently rejects unrelated requests that happen to mention a stat.
    const query = [...new Set(terms(question))].filter(token=>!forModel||frequencies.has(token));
    if(!query.length)return [];
    const rankMatch=question.match(/(?:神祇|神格|deity)[^\d]{0,12}(\d+)|\b(\d+)\s*(?:級|階|rank)[^\d]{0,6}(?:神祇|神格|deity)/iu);
    const deityRank=rankMatch?Number(rankMatch[1]??rankMatch[2]):1;
    return rows.map(row=>{
      if(row.doc.rank&&row.doc.rank!==deityRank)return null;
      let score=0,matched=0;
      for(const token of query){const f=row.tf.get(token)??0;if(f){matched++;score+=idf(token)*(f*2.2)/(f+1.2*(0.25+0.75*row.tokens.length/average));}}
      // Apply title relevance before the minimum score gate; a valid Wiki
      // heading must not disappear because its term is common in the corpus.
      if(question.includes(row.doc.title)&&row.doc.title.length>=2)score+=8;
      if(matched<Math.min(2,query.length)&&!(matched===1&&query.length<=3)||score<1.8)return null;
      if(/\b(?:AGI|STR|VIT|INT|DEX|LUK)\b/i.test(question)&&row.doc.section==='stats')score+=8;
      if(/精煉|精練/.test(question)&&row.doc.section==='gear')score+=6;
      if(/哪裡|哪裏|在哪|掉落|取得|獲得|\b(?:where|obtain|get)\b/i.test(question)&&['collection','equip','cards','pets'].includes(row.doc.section))score+=6;
      return {...row.doc,score,coverage:matched/query.length};
    }).filter(Boolean).filter(row=>row.coverage>=0.24).sort((a,b)=>b.score-a.score).slice(0,4);
  }
  function answer({question,progress},{forModel=false}={}) {
    if (typeof question !== 'string' || !question.trim() || question.length>500) throw Object.assign(Error('請輸入 1–500 字的問題。'),{status:400});
    question = question.normalize('NFKC').trim();
    if (forbidden.test(question)) return {status:'refused',answer:REFUSAL,sources:[]};
    const current = safeProgress(progress);
    const personal = /我的|我目前|我現在|我能|我可以|我還|我有|我該|依.{0,5}存檔|存檔|目前角色|\b(?:my|can i|should i|save)\b/iu.test(question);
    const stageQuestion = /關卡|地圖|能打|可以打|去哪|解鎖|卡關|下一|\b(?:stage|map|unlock|next)\b/iu.test(question);
    const profileQuestion = /等級|職業|素質|狀態|進度|裝備|分數|評分|GS|卡普拉|天賦|精煉|背包|道具|材料|卡片|戰績|寵物|\b(?:level|job|stat|gear|equipment|inventory|progress|kafra|talent|pet)\b/iu.test(question);
    const matches = retrieve(question,{forModel});
    let summary = '';
    if(personal && (stageQuestion||profileQuestion)) {
      if(!current)return {status:'unknown',answer:'目前無法讀取角色存檔。請選擇角色並重新進入南門後再試。',sources:[]};
      summary = `目前角色：${current.job}，Base Lv ${current.level}／Job Lv ${current.jobLevel}，GS ${current.gearScore}。`;
      if(stageQuestion){
        const available=current.stages.filter(stage=>stage.unlocked);
        summary+=`\n可進入：${available.map(stage=>stage.name).join('、')||'沒有符合條件的關卡'}。`;
        const next=current.stages.find(stage=>!stage.unlocked&&!stage.cleared);
        if(next){const needs=[];if(current.gearScore<next.gsMin)needs.push(`GS ${next.gsMin}（還差 ${next.gsMin-current.gearScore}）`);if(current.jobLevel<next.jobLvMin)needs.push(`Job Lv ${next.jobLvMin}`);if(!next.mvpOk&&next.needMvp)needs.push(`擊敗 ${next.needMvp}`);if(!next.storyOk)needs.push('完成前置劇情');summary+=`\n下一個未通關關卡「${next.name}」${needs.length?'尚需：'+needs.join('、'):'尚未開放，請至遠征隊長確認條件'}。`;}
      }
      if(/裝備|精煉|equipment|gear/iu.test(question))summary+=`\n已裝備：${current.equipment.map(item=>`${item.name} +${item.refine}${item.cards.length?'（'+item.cards.join('、')+'）':''}`).join('、')||'沒有裝備'}。`;
      if(/素質|配點|stat/iu.test(question))summary+=`\n素質：${Object.entries(current.stats).map(([key,n])=>`${key.toUpperCase()} ${n}`).join('、')||'沒有資料'}。`;
      if(/卡普拉|kafra|背包|材料|道具/iu.test(question))summary+=`\n卡普拉點數 ${current.kafra}，珠寶粉塵 ${current.dust}，背包裝備 ${current.inventoryCount} 件。`;
      if(/戰績|進度|progress/iu.test(question))summary+=`\n出戰 ${current.record.runs} 次，勝利 ${current.record.wins} 次，總擊殺 ${current.record.totalKills}。`;
      if(/卡片|材料|\bcards?\b|\bmaterials?\b/iu.test(question)){
        const kind=/卡片|\bcards?\b/iu.test(question)?'card':'material';
        const owned=current.resources.filter(item=>item.kind===kind&&item.count>0);
        const named=owned.filter(item=>question.includes(item.name));
        summary+=`\n持有${kind==='card'?'卡片':'材料'}：${(named.length?named:owned).slice(0,30).map(item=>`${item.name} ×${item.count}`).join('、')||'未持有'}。`;
      }
      if(/天賦|\btalents?\b/iu.test(question))summary+=`\n已學天賦：${current.learnedTalents.map(item=>`${item.name} Lv ${item.rank}`).join('、')||'尚未學習'}。`;
      if(/寵物|\bpets?\b/iu.test(question))summary+=`\n寵物：${current.pets.map(item=>`${item.name}${item.active?'（攜帶中）':''}，親密度 ${item.intimacy}${item.accessory?'，已裝配件':''}`).join('；')||'尚未擁有'}。`;
    }
    if(!summary&&!matches.length)return {status:'unknown',answer:UNKNOWN,sources:[]};
    const limit=guideTopicIntent(question)?.kind==='clarify'?4:3;
    const sources = matches.filter(match=>match.score>=matches[0].score*0.6).slice(0,limit).map(({id,section,title,text})=>({id,section,title,text}));
    const snippets=sources.map((source,index)=>`[${index+1}] ${source.title}\n${excerpt(source.text,question)}`);
    if(summary)sources.push({id:'save:current',section:'save',title:'目前角色存檔',text:summary});
    return {status:'answered',answer:[summary,...snippets].filter(Boolean).join('\n\n'),sources,corpusVersion:corpus.fingerprint};
  }
  function modelContext(input) {
    const result=answer(input,{forModel:true});
    if(result.status!=='answered')return result;
    const current=safeProgress(input.progress);
    const evidence=result.sources.filter(source=>source.section!=='save');
    if(current){
      // Never send raw request fields, names, credentials or arbitrary strings.
      const snapshot={...current,resources:current.resources.slice(0,40),learnedTalents:current.learnedTalents.slice(0,40),pets:current.pets.slice(0,20)};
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
