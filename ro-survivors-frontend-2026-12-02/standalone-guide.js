import { sanitizeGuideProgress } from './standalone-guide-progress.js';

export function guideServerURL(value,base=document.baseURI) {
  const url=new URL(value||'./guide/',base),page=new URL(base);
  if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||url.origin===page.origin||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw Error('Invalid guide endpoint');
  if(!url.pathname.endsWith('/'))url.pathname+='/';
  return url;
}

export function mountGameGuide({root,readProgress=()=>null,guard=()=>{},fetcher=globalThis.fetch.bind(globalThis)}) {
  let disposed=false,request=null,timer=0,config=null;
  const host=document.createElement('div');host.className='town-guide';
  host.innerHTML=`<button id="town-guide-launch" class="ro-btn town-guide-launch" type="button" aria-expanded="false" aria-controls="town-guide-panel"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1Z"/><path d="M12 5v15"/></svg>問圖書館員</button>
    <section id="town-guide-panel" class="ro-window town-guide-panel" role="region" aria-labelledby="town-guide-title" hidden>
      <div class="ro-title"><span id="town-guide-title">圖書館員問答</span><button class="ro-btn small" type="button" id="town-guide-close" aria-label="關閉圖書館員問答">關閉</button></div>
      <p class="guide-intro">AI 依遊戲 Wiki 與目前角色的存檔整理回答。</p>
      <div class="guide-log" role="log" aria-live="polite" aria-relevant="additions" tabindex="0" aria-label="與圖書館員的問答紀錄"></div>
      <div class="guide-examples" aria-label="建議問題"><button type="button" class="ro-btn small">我現在能打哪些關卡？</button><button type="button" class="ro-btn small">精煉有什麼風險？</button></div>
      <form class="guide-form"><label for="town-guide-question">想問什麼遊戲問題？</label><div class="guide-input-row"><textarea id="town-guide-question" class="ro-input" rows="2" maxlength="500" placeholder="例如：我的 GS 還差多少才能進下一關？" required></textarea><button class="ro-btn primary guide-send" type="submit">送出</button></div><p class="guide-note">送出時會將 Wiki 與角色進度摘要交由 AI 回答，不含姓名與聊天紀錄。僅回答本遊戲問題。</p></form>
    </section>`;
  root.append(host);root.classList.add('has-game-guide');
  const launch=host.querySelector('#town-guide-launch'),panel=host.querySelector('#town-guide-panel'),input=host.querySelector('textarea'),form=host.querySelector('form'),send=host.querySelector('.guide-send'),log=host.querySelector('.guide-log');
  host.addEventListener('pointerdown',event=>{guard();event.stopPropagation();});
  host.addEventListener('click',event=>event.stopPropagation());
  host.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();}});
  host.addEventListener('keyup',event=>event.stopPropagation());
  const resize=()=>{if(!panel.hidden)log.scrollTop=log.scrollHeight;};
  window.addEventListener('resize',resize);
  function open(){if(disposed)return;guard();panel.hidden=false;launch.setAttribute('aria-expanded','true');resize();input.focus();}
  function close(){panel.hidden=true;launch.setAttribute('aria-expanded','false');launch.focus();}
  launch.onclick=()=>panel.hidden?open():close();host.querySelector('#town-guide-close').onclick=close;
  function message(who,text){
    const article=document.createElement('article');article.className=`guide-message guide-${who}`;
    const name=document.createElement('b');name.textContent=who==='player'?'你':'圖書館員';
    const body=document.createElement('p');body.textContent=text;article.append(name,body);log.append(article);
    // Limit only the local display, not the knowledge base or save.
    while(log.children.length>24)log.firstElementChild.remove();
    log.scrollTop=log.scrollHeight;
    return {article,body};
  }
  message('librarian','可以問我職業、裝備、精煉、關卡，或「我現在能打哪些關卡？」。查不到的資料，我會直接告訴你。');
  async function submit(question){
    if(disposed||request||!question.trim())return;
    question=question.trim().slice(0,500);guard();input.value='';
    message('player',question);const pending=message('librarian','正在查閱 Wiki 與目前角色進度…');
    request=new AbortController();const controller=request;timer=setTimeout(()=>controller.abort(),25000);
    send.disabled=true;host.querySelector('.guide-examples').hidden=true;form.setAttribute('aria-busy','true');
    try{
      if(!config){const response=await fetcher(new URL('./standalone-guide-config.json',document.baseURI),{cache:'no-store',credentials:'omit',signal:controller.signal});if(!response.ok)throw Error('config');config=await response.json();}
      if(config.enabled===false)throw Error('disabled');
      const endpoint=new URL('ask',guideServerURL(config.serverUrl));
      // Re-read on every question: gear changes and imported saves are visible
      // without re-entering town. Failure never substitutes another character.
      const progress=sanitizeGuideProgress(readProgress());
      const response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,progress}),cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
      if(!response.ok)throw Error(response.status===429?'rate':response.status===503?'model':'offline');
      const result=await response.json();
      if(disposed||controller.signal.aborted)return;
      if(!['answered','refused','unknown'].includes(result.status)||typeof result.answer!=='string'||result.answer.length>16000)throw Error('response');
      pending.body.textContent=result.answer;pending.article.dataset.status=result.status;
      if(Array.isArray(result.sources)&&result.sources.length){
        const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='查看回答依據';details.append(summary);
        for(const source of result.sources.slice(0,5)){const item=document.createElement('p');item.className='guide-source';item.textContent=`${String(source.title??'Wiki').slice(0,120)}\n${String(source.text??'').slice(0,2200)}`;details.append(item);}
        pending.article.append(details);
      }
    }catch(error){
      if(disposed)return;
      pending.body.textContent=({rate:'詢問太頻繁，請稍候一分鐘再試。',model:'AI 問答服務暫時無法使用，請稍後重試。',disabled:'問答服務尚未開放，請稍後再試。'})[error.message]??(controller.signal.aborted?'查詢逾時，請重新送出問題。':'暫時連不上圖書館員，請確認連線後重試。');
      const retry=document.createElement('button');retry.type='button';retry.className='ro-btn small';retry.textContent='重試這個問題';retry.onclick=()=>{if(!request){retry.remove();void submit(question);}};pending.article.append(retry);
    }finally{
      clearTimeout(timer);if(request===controller)request=null;
      if(!disposed){send.disabled=false;form.removeAttribute('aria-busy');log.scrollTop=log.scrollHeight;}
    }
  }
  form.addEventListener('submit',event=>{event.preventDefault();void submit(input.value);});
  input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();void submit(input.value);}});
  host.querySelectorAll('.guide-examples button').forEach(button=>button.onclick=()=>{void submit(button.textContent);});
  return {open,destroy(){disposed=true;request?.abort();clearTimeout(timer);window.removeEventListener('resize',resize);host.remove();root.classList.remove('has-game-guide');}};
}
