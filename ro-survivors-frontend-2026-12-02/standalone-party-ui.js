import {openParty, partyErrorText, partyServerURL} from "./standalone-party-client.js";
import {PARTY_DEFAULT_TRIP, PARTY_LIMIT} from "./standalone-party-protocol.js";
import {consumePartyInvitation,partyInvitationURL} from "./standalone-party-invite.js";

const escape = value => String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

// Extends the native NPC dialog and town action row; no second window system.
export async function mountStandaloneParty({actions,profile,showDialog,hideDialog,dialogRoot,optionsRoot,canStart,onStart,onError=()=>{},interactionBlocked=()=>false,configLoader,describeTrip=null,stageName=null,chooseTrip=null,onChange=()=>{}}) {
  let config;
  try {config=await (configLoader?configLoader():fetch(new URL("./standalone-party-config.json",import.meta.url)).then(r=>r.json()));}
  catch{return null;}
  if(config?.enabled!==true)return null;
  try{partyServerURL(config.serverUrl);}catch{return null;}
  let client=null,room=null,opened=false,destroyed=false,starting=false,busy=false,code="",error="",connection="connecting",invited=false,notice="",more=false,focusMore=false;
  const button=document.createElement("button");button.id="town-party";button.type="button";button.className="ro-btn";button.textContent="組隊";
  actions.insertBefore(button,actions.querySelector("#town-exit"));
  actions.classList.add("has-party");
  button.onclick=()=>{opened=true;render();};
  const closeDialog=()=>{opened=false;hideDialog();};
  // Notifies the south-gate party window; battle uses its own teammate frame.
  const readyBlocked=()=>{
    if(!client||!room||room.phase!=="lobby"||connection!=="online"||busy||starting||destroyed)return true;
    try{return !!canStart(room.trip);}catch{return true;}
  };
  const changed=()=>{try{onChange({room:destroyed||starting?null:room,me:client?.me??null,connection,canReady:!readyBlocked()});}catch{}};
  // Shared by the dialog's 準備 button and the south-gate party window.
  function toggleReady(){
    if(readyBlocked()||interactionBlocked())return false;
    const me=room.members.find(member=>member.mid===client.me);
    client.setProfile(profile());return client.ready(!me?.ready)!==false;
  }
  const updateButton=()=>{button.textContent=room?`組隊 ${room.members.length}/${PARTY_LIMIT}`:"組隊";changed();};
  function showFailure(reason){error=partyErrorText(reason);if(!destroyed)render();else onError(error);}
  async function enter(join){
    if(busy||client||destroyed)return false;
    busy=true;error="";notice="";render();
    try{
      const next=await openParty({serverUrl:config.serverUrl,profile:profile(),code:join?code:null,trip:PARTY_DEFAULT_TRIP,
        onRoom:value=>{room=value;updateButton();render();},
        onStatus:value=>{connection=value;changed();render();},onError:showFailure,
        onStart:value=>{
          if(destroyed||starting)return;
          const blocked=canStart(value.trip);
          if(blocked){error=blocked;client?.close();client=null;room=null;updateButton();render();return;}
          starting=true;opened=false;hideDialog();changed();onStart(client,value);
        },
      });
      if(destroyed){next.close();return;}
      client=next;room=next.room;invited=false;more=false;updateButton();return true;
    }catch(reason){showFailure(reason.message);return false;}
    finally{busy=false;render();}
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
      if(client&&room?.phase==="lobby"&&room.leader===client.me&&client.setTrip(trip))notice="已更新地圖與難度，請所有隊員重新準備。";
      else error="目前無法更改地圖，請確認戰鬥連線後再試。";
      render();
    },()=>{if(back())render();});
  }
  function leaveParty(){client?.close();client=null;room=null;error="";more=false;updateButton();render();}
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
    if(destroyed||!opened)return;
    const focus=optionsRoot()?.querySelector(":focus")?.dataset.partyAction;
    let html,buttons;
    if(!room){
      // Direct invitations in the south gate are the main path; the room code is a folded fallback.
      const codeField=`<label for="party-room-code">${invited?"受邀隊伍":"房號"}</label><input id="party-room-code" class="ro-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${escape(code)}">`;
      html=`<div class="standalone-party"><p>${invited?"已收到隊伍邀請。使用目前選擇的角色，確認後加入隊伍。":"點南門玩家即可邀請組隊，由隊長選擇地圖與難度。"}</p>${invited?codeField:""}<p class="party-note">各自使用自己的角色；掉落裝備、卡片與寵物蛋每人各一份，結算後存入本機。</p>${invited?"":`<details class="party-more"${more?" open":""}><summary>其他加入方式</summary><div class="party-more-body">${codeField}<p class="party-note">朋友給你房號時，輸入後按「用房號加入」。</p></div></details>`}${busy?'<p role="status">正在加入隊伍…</p>':""}${error?`<p class="error" role="alert">${escape(error)}</p>`:""}</div>`;
      buttons=[...(invited?[{label:"接受邀請並加入",primary:true,key:"join",run:()=>enter(true)},{label:"自行建立隊伍",key:"create",run:()=>enter(false)}]:[{label:"建立隊伍",primary:true,key:"create",run:()=>enter(false)},...more?[{label:"用房號加入",key:"join",run:()=>enter(true)}]:[]]),{label:"返回南門",key:"close",run:closeDialog}];
    }else{
      const me=room.members.find(member=>member.mid===client?.me),leader=room.leader===client?.me;
      const blocked=canStart(room.trip),ready=room.members.length>=2&&room.members.every(member=>member.online&&member.ready);
      const rows=Array.from({length:PARTY_LIMIT},(_,index)=>{
        const member=room.members[index];
        return member?`<li><strong>${escape(member.name)}${member.mid===room.leader?' <small>隊長</small>':""}</strong><span>${!member.online?"重新連線中":member.ready?"已準備":"尚未準備"}</span></li>`:'<li class="party-empty"><span>等待隊員加入</span></li>';
      }).join("");
      const full=room.members.length>=PARTY_LIMIT;
      html=`<div class="standalone-party">${full?"":'<p class="party-note">點南門玩家即可邀請入隊。</p>'}<div class="party-trip">${tripSummary(room.trip)}${chooseTrip&&!leader?'<p class="party-note">由隊長選擇地圖與難度。</p>':""}</div><ul class="party-members">${rows}</ul><p class="party-note" role="status">${notice|| (connection==="online"?"全員準備後，由隊長出發。":"戰鬥連線中斷，正在重連…")}</p>${blocked?`<p class="error">${escape(blocked)}</p>`:""}${error?`<p class="error" role="alert">${escape(error)}</p>`:""}<details class="party-more"${more?" open":""}><summary>其他加入方式</summary><div class="party-more-body"><label for="party-invite-link">邀請連結</label><input id="party-invite-link" class="ro-input" value="${escape(partyInvitationURL(document.baseURI,room.code))}" readonly><p class="party-note">不在南門的朋友開啟連結，選好自己的角色後就會加入。</p><label for="party-current-code">房號</label><input id="party-current-code" class="ro-input" value="${escape(room.code)}" readonly></div></details></div>`;
      buttons=[{label:me?.ready?"取消準備":"準備",primary:!me?.ready,key:"ready",disabled:connection!=="online"||!!blocked,
        run:toggleReady},
        {label:navigator.share?"分享邀請連結":"複製邀請連結",key:"share",run:()=>void shareInvitation()},
        ...leader&&chooseTrip?[{label:"選擇地圖",key:"trip",disabled:connection!=="online",run:pickTrip}]:[],
        ...leader?[{label:"出發",primary:true,key:"start",disabled:!ready||connection!=="online",run:()=>client.start()}]:[],
        {label:"離開隊伍",key:"leave",run:leaveParty},{label:"返回南門",key:"close",run:closeDialog}];
    }
    showDialog("組隊",html,buttons);
    const input=dialogRoot()?.querySelector("#party-room-code");
    if(input){input.disabled=busy;input.oninput=()=>{code=input.value.trim().toUpperCase();};input.onkeydown=event=>{if(event.key==="Enter"){event.preventDefault();code=input.value.trim().toUpperCase();void enter(true);}};}
    const current=dialogRoot()?.querySelector("#party-current-code");if(current)current.onclick=()=>current.select();
    const invite=dialogRoot()?.querySelector("#party-invite-link");if(invite)invite.onclick=()=>invite.select();
    const details=dialogRoot()?.querySelector(".party-more");
    if(details){
      details.ontoggle=()=>{if(details.open===more)return;more=details.open;focusMore=true;render();};
      if(focusMore){focusMore=false;details.querySelector("summary").focus();}
    }
    for(const [index,node]of [...(optionsRoot()?.querySelectorAll("button")??[])].entries()){
      node.dataset.partyAction=buttons[index].key;node.disabled=busy||buttons[index].disabled===true;
      node.classList.add("party-action");node.classList.toggle("party-primary",buttons[index].primary===true);
      if(focus===buttons[index].key&&!node.disabled)node.focus();
    }
  }
  window.addEventListener("hashchange",receiveInvitation);receiveInvitation();
  return Object.freeze({
    get room(){return room;},
    get working(){return busy||starting||destroyed;},
    get busy(){return busy||starting||destroyed||interactionBlocked();},
    open(){if(destroyed)return;opened=true;render();},
    toggleReady,
    // The party window's 退出: leaves and, if the menu is open, shows it without a party.
    quit(){if(busy||starting||destroyed||!client)return false;leaveParty();return true;},
    hide(){opened=false;},
    leave(){if(busy||starting||destroyed)return false;opened=false;leaveParty();return true;},
    async ensureRoom(){if(!client)await enter(false);return room;},
    async joinInvitation(value){
      if(client||busy||starting||destroyed||interactionBlocked())return false;
      code=value;opened=true;invited=true;return await enter(true);
    },
    editingCharacter(){if(client&&room?.phase==="lobby")client.ready(false);},
    destroy(){destroyed=true;changed();window.removeEventListener("hashchange",receiveInvitation);button.remove();actions.classList.remove("has-party");if(!starting)client?.close();},
  });
}
