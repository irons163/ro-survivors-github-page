import {PVP_TRIP,pvpRoomLimit,pvpFormat,pvpRules,pvpRulesName,pvpCharacterBattle,PVP_FAIR_UI_ENABLED} from "./standalone-pvp-protocol.js";
import {openParty, partyErrorText, partyServerURL, savedParty, waitingPartyBattle} from "./standalone-party-client.js";
import {PARTY_DEFAULT_TRIP, PARTY_LIMIT} from "./standalone-party-protocol.js";
import {consumePartyInvitation,partyInvitationURL} from "./standalone-party-invite.js";

const escape = value => String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

const loadPartyConfig=configLoader=>configLoader?configLoader():fetch(new URL("./standalone-party-config.json",import.meta.url)).then(r=>r.json());

// The central plaza asks this on entry: a party battle this tab dropped out of
// (a reload, a lost connection) that the south gate can still take it back to.
export async function waitingStandalonePartyBattle(name,{configLoader=null}={}) {
  try{
    const config=await loadPartyConfig(configLoader);
    return config?.enabled===true ? waitingPartyBattle(config.serverUrl,name) : null;
  }catch{return null;}
}

// Extends the native NPC dialog and town action row; no second window system.
export async function mountStandaloneParty({actions,profile,showDialog,hideDialog,dialogRoot,optionsRoot,canStart,onStart,onError=()=>{},interactionBlocked=()=>false,configLoader,describeTrip=null,stageName=null,chooseTrip=null,pendingRun=()=>null,abandonRun=null,pvpBuild=null,onChange=()=>{},resume=null,beforeQuickPvp=()=>{}}) {
  let config;
  try {config=await loadPartyConfig(configLoader);}
  catch{resume?.close();return null;}
  if(config?.enabled!==true){resume?.close();return null;}
  try{partyServerURL(config.serverUrl);}catch{resume?.close();return null;}
  let quickAck=null,quickAbort=null,quickPending=false;
  let pvpEditor=null,selectedPvpRules=PVP_FAIR_UI_ENABLED?"fair":"character";
  let client=null,room=null,opened=false,destroyed=false,starting=false,busy=false,code="",error="",connection="connecting",invited=false,notice="",more=false,focusMore=false,confirming=false;
  const button=document.createElement("button");button.id="town-party";button.type="button";button.className="ro-btn";button.textContent="組隊";
  actions.insertBefore(button,actions.querySelector("#town-exit"));
  actions.classList.add("has-party");
  const quickButton=document.createElement("button");quickButton.id="town-quick-pvp";quickButton.type="button";quickButton.className="ro-btn";quickButton.textContent="快速對戰";
  quickButton.onclick=chooseQuickPvp;
  const quickActions=actions.closest("#south-gate-town")?.querySelector(".town-quick-actions");
  if(quickActions)quickActions.append(quickButton);else actions.insertBefore(quickButton,button);
  const queueTrip=()=>room?.quickQueue?PVP_TRIP:room?.trip;
  const queueMode=()=>room?.quickQueue?"pvp":room?.mode;
  const queueRules=()=>room?.quickQueue?"character":pvpRules(room);
  function syncQuickButton(){
    quickButton.textContent=room?.quickQueue?"配對中":"快速對戰";
    quickButton.disabled=busy||starting||destroyed||!!room&&(room.phase!=="lobby"||!room.quickQueue&&(room.members.length>2||room.leader!==client?.me));
    quickButton.title=room?.members.length>2?"2v2 最多兩人組隊排隊":room&&!room.quickQueue&&room.leader!==client?.me?"由隊長加入快速對戰":"";
  }
  function autoReadyQuick(){
    if(!client?.online||!room?.quickQueue||quickAck===room.quickQueue.id)return;
    quickAck=room.quickQueue.id;
    const blocked=canStart(PVP_TRIP,"pvp","character");
    if(blocked){error=blocked;client.cancelQuick();render();return;}
    client.setProfile(profile("pvp","character"));client.ready(true);
  }
  function cancelQuickPvp(){
    if(quickPending){quickAbort?.abort();closeDialog();return;}
    if(!room?.quickQueue)return;
    if(room.members.length===1)leaveParty();else client?.cancelQuick();
    closeDialog();
  }
  function chooseQuickPvp(){
    if(destroyed||starting||busy)return;
    if(room?.quickQueue){opened=true;render();return;}
    if(room&&(room.phase!=="lobby"||room.leader!==client?.me))return;
    opened=false;
    const count=room?.members.length??1;
    const specs=[{label:"1 vs 1",size:1,primary:count===1,disabled:count>1},{label:count===2?"兩人一起排 2 vs 2":"2 vs 2",size:2,primary:count===2,disabled:count>2},{label:"返回南門",run:closeDialog}];
    showDialog("快速對戰",`<div class="standalone-party"><p>角色裝備戰：帶入目前角色的全部配置。</p><p>${count===2?"你們兩人會保留同隊，再配對另一隊。":"選擇人數後自動配對；單人也能排 2v2。"}人數湊齊後自動進入對戰。等待時可取消。</p>${count>2?'<p class="error">2v2 最多兩人組隊排隊，請先調整隊伍人數。</p>':""}</div>`,specs.map(spec=>({...spec,run:spec.size?()=>{
      const blocked=canStart(PVP_TRIP,"pvp","character");if(blocked){error=blocked;opened=true;render();return;}
      beforeQuickPvp();opened=true;selectedPvpRules="character";
      if(client){if(client.queuePvp(spec.size))notice="正在加入快速對戰…";render();}
      else void enter(false,PVP_TRIP,"pvp",spec.size,true);
    }:spec.run})));
    for(const [i,node]of [...(optionsRoot()?.querySelectorAll("button")??[])].entries()){node.dataset.quickFormat=String(specs[i]?.size??"cancel");node.disabled=specs[i]?.disabled===true;}
  }
  // On phones the action row wraps below the place heading, whose height
  // depends on the town buttons it holds; follow its measured bottom.
  const heading=actions.parentElement?.querySelector(".town-heading");
  const placeActions=()=>{if(heading)actions.style.setProperty("--town-heading-bottom",`${Math.ceil(heading.getBoundingClientRect().bottom)}px`);};
  const headingObserver=heading&&typeof ResizeObserver==="function"?new ResizeObserver(placeActions):null;
  headingObserver?.observe(heading);window.addEventListener("resize",placeActions);placeActions();
  button.onclick=()=>{opened=true;render();};
  const closeDialog=()=>{opened=false;hideDialog();};
  // Notifies the south-gate party window; battle uses its own teammate frame.
  const readyBlocked=()=>{
    if(!client||!room||room.phase!=="lobby"||connection!=="online"||busy||starting||destroyed)return true;
    try{return !!canStart(queueTrip(),queueMode(),queueRules());}catch{return true;}
  };
  const partyReady=()=>room?.phase==="lobby"&&!room.quickQueue&&room.leader===client?.me
    &&room.members.length>=(room.mode==="pvp"?pvpRoomLimit(room):2)
    &&room.members.every(member=>member.online&&member.ready);
  const changed=()=>{
    const canReady=!readyBlocked();
    try{onChange({room:destroyed||starting?null:room,me:client?.me??null,connection,canReady,canDepart:canReady&&partyReady()});}catch{}
  };
  function start(){
    if(!partyReady()||readyBlocked())return false;
    return client.start()!==false;
  }
  // Shared by the dialog's 準備 button and the south-gate party window.
  function toggleReady(){
    if(readyBlocked()||interactionBlocked())return false;
    const me=room.members.find(member=>member.mid===client.me);
    client.setProfile(profile(queueMode(),queueRules()));return client.ready(!me?.ready)!==false;
  }
  const updateButton=()=>{syncQuickButton();button.textContent=room?`${room.mode==="pvp"?"PVP":"組隊"} ${room.members.length}/${room.mode==="pvp"?pvpRoomLimit(room):PARTY_LIMIT}`:"組隊";changed();};
  function showFailure(reason){error=partyErrorText(reason);if(!destroyed)render();else onError(error);}
  const handlers={
    onRoom:value=>{const wasQueued=!!room?.quickQueue;room=value;if(room.mode==="pvp"&&room.phase==="finished")notice=room.pvp?.cancelled??"這場對戰已結束，請返回南門重新加入。";if(wasQueued&&!room.quickQueue&&room.phase==="lobby")notice="已取消快速對戰配對，原隊伍保留。";if(!room.quickQueue)quickAck=null;updateButton();render();autoReadyQuick();},
    onStatus:value=>{connection=value;if(value!=="online")quickAck=null;changed();render();autoReadyQuick();},onError:showFailure,
    onStart:value=>{
      if(destroyed||starting)return;
      const blocked=canStart(value.trip,value.mode,pvpRules(value));
      if(blocked){error=blocked;client?.close();client=null;room=null;updateButton();render();return;}
      pvpEditor?.close();starting=true;opened=false;hideDialog();changed();onStart(client,value);
    },
  };
  // After a party battle the same connection comes back here: the team stays
  // together in the lobby and can ready up for another run.
  if(resume&&!resume.closed&&resume.room){
    client=resume;room=resume.room;
    notice="戰鬥結束，隊伍仍保留。全員準備後，由隊長再次出發。";
    resume.rebind(handlers);updateButton();
  }else{
    resume?.close();
    let saved=null;try{saved=savedParty(config.serverUrl,profile()?.name);}catch{}
    if(saved)void restore(saved);
  }
  // A page reload drops the connection but not the party slot: reconnect to it
  // with the saved token, keeping the same slot and role. If the slot is gone,
  // fall back quietly to the no-party menu.
  async function restore(saved){
    if(busy||client||destroyed)return;
    // Buttons stay disabled until the service answers either way.
    busy=true;let restoring=true,next=null;
    const settle=()=>{if(!restoring)return false;restoring=false;busy=false;return true;};
    try{
      next=await openParty({serverUrl:config.serverUrl,profile:profile(),saved,...handlers,
        onRoom:value=>{settle();handlers.onRoom(value);},
        onError:reason=>{
          if(!settle())return showFailure(reason);
          if(client===next){client=null;room=null;updateButton();}
          render();
        }});
      if(destroyed){next.close();return;}
      if(next.closed)settle();else client=next;
    }catch{settle();}
    render();
  }
  async function enter(join,trip=PARTY_DEFAULT_TRIP,mode="coop",teamSize=2,quick=false){
    if(busy||client||destroyed)return false;
    busy=true;quickPending=quick;quickAbort=quick?new AbortController():null;const request=quickAbort,timer=quick?setTimeout(()=>request.abort(),25000):null;error="";notice="";syncQuickButton();render();
    try{
      const next=await openParty({serverUrl:config.serverUrl,profile:profile(mode,selectedPvpRules),code:join?code:null,trip,mode,teamSize,pvpRules:selectedPvpRules,quick,requestSignal:request?.signal,...Object.fromEntries(Object.entries(handlers).map(([key,fn])=>[key,(...args)=>{if(!request?.signal.aborted)fn(...args);}]))});
      if(destroyed||request?.signal.aborted){next.close();return;}
      client=next;room=next.room;if(room.mode==="pvp")client.setProfile(profile("pvp",pvpRules(room)));invited=false;more=false;updateButton();autoReadyQuick();return true;
    }catch(reason){if(!request?.signal.aborted)showFailure(reason.message);return false;}
    finally{clearTimeout(timer);busy=false;quickPending=false;quickAbort=null;syncQuickButton();render();}
  }
  const tripName=trip=>{try{return stageName?.(trip.stage)||"遠征地圖";}catch{return "遠征地圖";}};
  function tripSummary(trip){
    let html=null;try{html=describeTrip?.(trip);}catch{}
    return html||`<strong>${escape(tripName(trip))}</strong>`;
  }
  // The leader reuses the native stage picker and difficulty dialog; the room
  // service resets readiness whenever the trip changes.
  function pickTrip(){
    if(!chooseTrip||!client||!room||room.phase!=="lobby"||room.leader!==client.me||busy||starting||destroyed)return;
    opened=false;hideDialog();let settled=false;
    const back=()=>{if(settled||destroyed)return false;settled=true;opened=true;return true;};
    chooseTrip(trip=>{
      if(!back())return;
      if(client&&room?.phase==="lobby"&&room.leader===client.me&&client.setTrip(trip)){
        error="";
        notice="已更新地圖與難度，請所有隊員重新準備。";
      }
      else error="目前無法更改地圖，請確認戰鬥連線後再試。";
      render();
    },()=>{if(back())render();});
  }
  const pending=()=>{try{return pendingRun?.()??null;}catch{return null;}};
  const clock=seconds=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
  // An unfinished solo run blocks party battles; settle it here instead of sending the player away.
  function pendingBox(run){
    return `<div class="party-pending" role="group" aria-labelledby="party-pending-title"><div class="party-pending-text"><p id="party-pending-title"><strong>這個角色有一局未完成的單人戰鬥</strong></p><p class="party-note">${escape(run.stage)} · ${clock(run.time)} · Lv ${escape(run.level)}。放棄後會結算當時的經驗與掉落，才能加入組隊戰鬥。</p></div>${abandonRun?'<button type="button" class="ro-btn party-abandon" data-party-abandon>放棄進度</button>':""}</div>`;
  }
  function confirmAbandon(){
    const run=pending();
    if(!run||!abandonRun||busy||starting||destroyed)return;
    confirming=true;
    const back=()=>{confirming=false;if(destroyed)return;opened=true;render();};
    showDialog("放棄進度",`<div class="standalone-party"><p>確定放棄 <strong>${escape(run.stage)}</strong>（${clock(run.time)} · Lv ${escape(run.level)}）這一局？</p><p class="party-note">會立即結算當時獲得的經驗與掉落，這一局無法再繼續。</p></div>`,[
      {label:"取消",run:back},
      {label:"放棄並結算",primary:true,run:()=>{
        let result=null;
        try{result=abandonRun();}catch{error="無法放棄這一局，請稍後再試。";return back();}
        error="";
        notice=result?`已放棄並結算：Base EXP +${result.exp}、Job EXP +${result.jobExp}，掉落已存入角色。`:"已放棄未完成的戰鬥。";
        if(client&&room?.phase==="lobby")client.setProfile(profile(queueMode(),queueRules()));
        back();
      }},
    ]);
  }
  function editPvpBuild(){
    if(!PVP_FAIR_UI_ENABLED||!pvpBuild||starting||destroyed||pvpCharacterBattle(room))return;
    const wasOpened=opened,pvp=room?.mode==="pvp";
    if(pvp)client.ready(false);
    opened=false;hideDialog();
    pvpEditor=pvpBuild.open({onApply:()=>{const currentPvp=room?.mode==="pvp";if(currentPvp){client?.ready(false);client?.setProfile(profile("pvp"));}notice=currentPvp?"已套用 PVP 配置，請重新準備。":"已儲存 PVP 配置，可在建立對戰前先行準備。";},onClose:()=>{pvpEditor=null;if(destroyed||starting)return;opened=wasOpened;render();}});
  }
  function leaveParty(){client?.close();client=null;room=null;error="";notice="";more=false;updateButton();render();}
  function receiveInvitation(){
    const invitation=consumePartyInvitation();if(!invitation)return;
    code=invitation;invited=true;opened=!interactionBlocked();notice="";
    error=client?"目前已有隊伍，請先離開隊伍，再接受新的邀請。":"";render();
  }
  async function shareInvitation(){
    if(!room)return;
    const url=partyInvitationURL(document.baseURI,room.code);
    try {
      if(navigator.share){await navigator.share({title:"RO Survivors 組隊邀請",text:`一起前往${tripName(room.trip)}！`,url});notice="邀請已分享，等待隊友加入。";}
      else {await navigator.clipboard.writeText(url);notice="邀請連結已複製，貼給隊友即可。";}
    }catch(reason){
      if(reason?.name==="AbortError")return;
      notice="請點邀請連結欄位，全選後複製並分享給隊友。";
    }
    render();
  }
  function render(){
    if(destroyed||!opened||confirming)return;
    const focus=optionsRoot()?.querySelector(":focus")?.dataset.partyAction;
    const ruleFocus=dialogRoot()?.querySelector('[name="party-pvp-rules"]:focus')?.value;
    const run=room?.mode==="pvp"?null:pending();
    let html,buttons;
    if(quickPending){
      html='<div class="standalone-party"><p role="status">正在加入快速對戰…</p></div>';
      buttons=[{label:"取消",key:"quick-cancel",row:"main",run:cancelQuickPvp}];
    }else if(room?.quickQueue){
      const size=room.quickQueue.teamSize,me=room.members.find(m=>m.mid===client?.me);
      html=`<div class="standalone-party"><p><strong>${size} vs ${size} 角色裝備戰・配對中</strong></p><p role="status">${room.members.length===2?"你們兩人會保持同隊，正在尋找對手…":"正在尋找玩家；人數湊齊後自動開戰…"}</p><ul class="party-members">${room.members.map(m=>`<li><strong>${escape(m.name)}</strong><span>${!m.online?"等待連線":m.ready?"已準備":"尚未準備"}</span></li>`).join("")}</ul><p class="party-note">取消配對會保留原本的兩人隊伍。想調整角色時可先取消，再從人物面板修改。</p>${error?`<p class="error">${escape(error)}</p>`:""}</div>`;
      buttons=[...me&&!me.ready?[{label:"準備",key:"ready",row:"main",run:toggleReady}]:[],{label:"取消配對",key:"quick-cancel",row:"main",run:cancelQuickPvp},{label:"收起視窗",key:"close",row:"quiet",run:closeDialog}];
    }else if(!room){
      // Direct invitations in the south gate are the main path; the room code is a folded fallback.
      const codeField=`<label for="party-room-code">${invited?"受邀隊伍":"房號"}</label><input id="party-room-code" class="ro-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${escape(code)}">`;
      html=`<div class="standalone-party"><p>${invited?"已收到隊伍邀請。使用目前選擇的角色，確認後加入隊伍。":"點南門玩家即可邀請組隊，由隊長選擇地圖與難度。"}</p>${invited?codeField:""}<p class="party-note">各自使用自己的角色；掉落裝備、卡片與寵物蛋每人各一份，結算後存入本機。</p>${run?pendingBox(run):""}${notice?`<p class="party-note" role="status">${escape(notice)}</p>`:""}${invited?"":`<details class="party-more"${more?" open":""}><summary>其他加入方式</summary><div class="party-more-body">${codeField}<p class="party-note">朋友給你房號時，輸入後按「用房號加入」。</p></div></details>`}${busy?'<p role="status">正在加入隊伍…</p>':""}${error?`<p class="error" role="alert">${escape(error)}</p>`:""}</div>`;
      if(PVP_FAIR_UI_ENABLED)html+=`<fieldset class="party-pvp-rules"><legend>PVP 規則</legend><div>${["fair","character"].map(value=>`<label><input type="radio" name="party-pvp-rules" value="${value}"${selectedPvpRules===value?" checked":""}${busy?" disabled":""}>${pvpRulesName({pvpRules:value})}</label>`).join("")}</div><p class="party-note">${selectedPvpRules==="character"?"帶入目前角色的等級、裝備、精煉、卡片、技能、寵物與帳號加成；出發時鎖定本場配置。":"統一提供 Lv 99 屬性點與滿額技能點，自行配置。"}</p></fieldset>`;
      else html+='<p class="party-note" data-pvp-rules="character">角色裝備戰：帶入目前角色的裝備、屬性、技能、寵物與帳號加成。</p>';
      buttons=[...(invited?[{label:"接受邀請並加入",primary:true,key:"join",row:"main",run:()=>enter(true)},{label:"自行建立隊伍",key:"create",row:"main",run:()=>enter(false)}]:[{label:"建立隊伍",primary:true,key:"create",row:"main",run:()=>enter(false)},...more?[{label:"用房號加入",key:"join",row:"main",run:()=>enter(true)}]:[]]),{label:"建立 1 vs 1 PVP",key:"create-pvp-1v1",row:"pvp",run:()=>enter(false,PVP_TRIP,"pvp",1)},{label:"建立 2 vs 2 PVP",key:"create-pvp",row:"pvp",run:()=>enter(false,PVP_TRIP,"pvp",2)},{label:"返回南門",key:"close",row:"quiet",run:closeDialog}];
    }else{
      const me=room.members.find(member=>member.mid===client?.me),leader=room.leader===client?.me;
      const pvp=room.mode==="pvp",character=pvpCharacterBattle(room),limit=pvp?pvpRoomLimit(room):PARTY_LIMIT;
      const blocked=canStart(room.trip,room.mode,pvpRules(room));
      const rows=Array.from({length:limit},(_,index)=>{
        const member=room.members[index];
        return member?`<li><strong>${pvp?`[${member.team===0?"A":"B"} 隊] `:""}${escape(member.name)}${member.mid===(pvp?room.members.find(m=>m.team===member.team)?.mid:room.leader)?' <small>隊長</small>':""}</strong><span>${!member.online?"重新連線中":member.ready?"已準備":"尚未準備"}</span></li>`:'<li class="party-empty"><span>等待隊員加入</span></li>';
      }).join("");
      const full=room.members.length>=limit;
      html=`<div class="standalone-party">${full?"":'<p class="party-note">點南門玩家即可邀請入隊。</p>'}<div class="party-trip"><div class="party-trip-text">${pvp?`<strong>${pvpFormat(room)} ${pvpRulesName(room)} · 十分鐘生存戰</strong><p class="party-note">各隊獨立清怪；擊殺後三秒，怪物以兩倍血量、攻擊與移速出現在對手場上。強化怪也會再次送回。陣亡無法復活；一方全滅會提前結算，否則十分鐘後比生還人數，再比擊殺數。${character?"帶入目前角色的等級、裝備、精煉、卡片、寶石、技能、寵物及帳號加成；出發時鎖定配置，重新連線也不會改變本場能力。":"不帶入裝備與原角色配點，統一提供 Lv 99 屬性點與滿額技能點。"}這場不計遠征進度與獎勵。換隊會與對方最後一位成員互換，並取消全員準備。</p>`:tripSummary(room.trip)}</div>${!pvp&&chooseTrip&&!leader?'<p class="party-note">由隊長選擇地圖與難度。</p>':""}</div><ul class="party-members">${rows}</ul>${pvp&&!character&&pvpBuild?`<p class="party-note">${escape(pvpBuild.summary())}</p>`:character?'<p class="party-note">準備前可從「人物」調整原角色；出發後，本場配置固定。</p>':""}<p class="party-note" role="status">${notice|| (connection!=="online"?"戰鬥連線中斷，正在重連…":room.phase==="lobby"?"全員準備後，由隊長出發。":"隊伍正在戰鬥中，結束後可以一起再出發。")}</p>${run?pendingBox(run):blocked?`<p class="error">${escape(blocked)}</p>`:""}${error?`<p class="error" role="alert">${escape(error)}</p>`:""}<details class="party-more"${more?" open":""}><summary>其他加入方式</summary><div class="party-more-body"><label for="party-invite-link">邀請連結</label><input id="party-invite-link" class="ro-input" value="${escape(partyInvitationURL(document.baseURI,room.code))}" readonly><p class="party-note">不在南門的朋友開啟連結，選好自己的角色後就會加入。</p><label for="party-current-code">房號</label><input id="party-current-code" class="ro-input" value="${escape(room.code)}" readonly></div></details></div>`;
      buttons=[{label:me?.ready?"取消準備":"準備",primary:!me?.ready,key:"ready",row:"main",disabled:connection!=="online"||!!blocked,
        run:toggleReady},
        {label:navigator.share?"分享邀請連結":"複製邀請連結",key:"share",row:"sub",run:()=>void shareInvitation()},
        ...!pvp&&leader&&chooseTrip?[{label:"選擇地圖",key:"trip",row:"sub",disabled:connection!=="online",run:pickTrip}]:[],
        ...PVP_FAIR_UI_ENABLED&&pvp&&!character&&pvpBuild?[{label:"PVP 屬性／技能配點",key:"build",row:"build",disabled:connection!=="online",run:editPvpBuild}]:[],
        ...pvp?[{label:`換到 ${me?.team===0?"B":"A"} 隊`,key:"team",row:"sub",disabled:connection!=="online",run:()=>client.setTeam(me?.team===0?1:0)}]:[],
        ...leader?[{label:pvp?"開始 PVP":"出發",primary:true,key:"start",row:"main",disabled:!partyReady()||connection!=="online"||!!blocked,run:start}]:[],
        {label:"離開隊伍",key:"leave",row:"quiet",run:leaveParty},{label:"返回南門",key:"close",row:"quiet",run:closeDialog}];
    }
    if(!quickPending&&!room?.quickQueue)buttons.push({label:"快速對戰",key:"quick-pvp",row:"quick",disabled:!!room&&(room.phase!=="lobby"||room.leader!==client?.me||room.members.length>2),run:chooseQuickPvp});
    if(PVP_FAIR_UI_ENABLED&&pvpBuild&&(room||selectedPvpRules==="fair")&&!pvpCharacterBattle(room)&&!buttons.some(button=>button.key==="build"))buttons.push({label:"PVP 屬性／技能配點",key:"build",row:"build",run:editPvpBuild});
    showDialog(quickPending||room?.quickQueue?"快速對戰":room?.mode==="pvp"?`${pvpFormat(room)} ${pvpRulesName(room)}`:"組隊",html,buttons);
    for(const radio of dialogRoot()?.querySelectorAll('[name="party-pvp-rules"]')??[])radio.onchange=()=>{if(!busy){selectedPvpRules=radio.value;render();}};
    const input=dialogRoot()?.querySelector("#party-room-code");
    if(input){input.disabled=busy;input.oninput=()=>{code=input.value.trim().toUpperCase();};input.onkeydown=event=>{if(event.key==="Enter"){event.preventDefault();code=input.value.trim().toUpperCase();void enter(true);}};}
    const current=dialogRoot()?.querySelector("#party-current-code");if(current)current.onclick=()=>current.select();
    const invite=dialogRoot()?.querySelector("#party-invite-link");if(invite)invite.onclick=()=>invite.select();
    const abandon=dialogRoot()?.querySelector("[data-party-abandon]");
    if(abandon){abandon.disabled=busy||starting;abandon.onclick=confirmAbandon;}
    const details=dialogRoot()?.querySelector(".party-more");
    if(details){
      details.ontoggle=()=>{if(!details.isConnected||details.open===more)return;more=details.open;focusMore=true;render();};
      if(focusMore){focusMore=false;details.querySelector("summary").focus();}
    }
    // Group the native dialog buttons: main actions, then room tools, then quiet exits.
    const options=optionsRoot(),rows=new Map();
    options?.querySelector(".spacer")?.remove();
    for(const [index,node]of [...(options?.querySelectorAll("button")??[])].entries()){
      const spec=buttons[index],kind=spec.row??"sub";
      node.dataset.partyAction=spec.key;node.disabled=busy&&!["build","quick-cancel"].includes(spec.key)||spec.disabled===true;
      node.classList.add("party-action");node.classList.toggle("party-primary",spec.primary===true);
      if(!rows.has(kind)){const row=document.createElement("div");row.className=`party-row party-row-${kind}`;rows.set(kind,row);}
      rows.get(kind).appendChild(node);
    }
    for(const kind of ["main","quick","pvp","build","sub","quiet"])if(rows.has(kind))options.appendChild(rows.get(kind));
    const refocus=focus&&options?.querySelector(`[data-party-action="${focus}"]`);
    if(refocus&&!refocus.disabled)refocus.focus();
    if(ruleFocus)dialogRoot()?.querySelector(`[name="party-pvp-rules"][value="${ruleFocus}"]`)?.focus();
  }
  window.addEventListener("hashchange",receiveInvitation);receiveInvitation();
  return Object.freeze({
    get room(){return room;},
    get working(){return busy||starting||destroyed;},
    get busy(){return busy||starting||destroyed||!!room?.quickQueue||interactionBlocked();},
    open(){if(destroyed)return;opened=true;render();},
    toggleReady,
    configurePvp:editPvpBuild,
    quickPvp:chooseQuickPvp,
    // The party window's 退出: leaves and, if the menu is open, shows it without a party.
    quit(){if(busy||starting||destroyed||!client)return false;leaveParty();return true;},
    hide(){opened=false;},
    leave(){if(busy||starting||destroyed)return false;opened=false;leaveParty();return true;},
    get me(){return client?.me??null;},
    get canReady(){return !readyBlocked();},
    // Quick party creates its room with the matched trip and joins without
    // opening the party dialog.
    async ensureRoom(trip){if(!client)await enter(false,trip);return room;},
    async joinInvitation(value,{quiet=false}={}){
      if(client||busy||starting||destroyed||(!quiet&&interactionBlocked()))return false;
      code=value;opened=!quiet;invited=!quiet;return await enter(true);
    },
    setReady(value){
      if(readyBlocked())return false;
      const me=room.members.find(member=>member.mid===client.me);
      if(!!me?.ready===!!value)return true;
      client.setProfile(profile(queueMode(),queueRules()));return client.ready(!!value)!==false;
    },
    start,
    editingCharacter(){if(client&&room?.phase==="lobby")client.ready(false);},
    // Another NPC (the special dungeon's world boss) sets the party's trip for the
    // leader. Readiness resets, as with the map picker; the party window opens.
    setTrip(trip,text="已更新隊伍目標，請所有隊員重新準備。"){
      if(!client||!room||room.quickQueue||room.phase!=="lobby"||room.leader!==client.me||connection!=="online"||busy||starting||destroyed)return false;
      if(!client.setTrip(trip))return false;
      error="";notice=text;opened=true;render();return true;
    },
    destroy(){destroyed=true;quickAbort?.abort();quickButton.remove();pvpEditor?.close();changed();window.removeEventListener("hashchange",receiveInvitation);button.remove();actions.classList.remove("has-party");headingObserver?.disconnect();window.removeEventListener("resize",placeActions);actions.style.removeProperty("--town-heading-bottom");if(!starting)client?.close();},
  });
}
