import {openParty, partyErrorText, partyServerURL} from "./standalone-party-client.js";
import {PARTY_DEFAULT_TRIP, PARTY_LIMIT} from "./standalone-party-protocol.js";

const escape = value => String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

// Extends the native NPC dialog and town action row; no second window system.
export async function mountStandaloneParty({actions,profile,showDialog,hideDialog,dialogRoot,optionsRoot,canStart,onStart,onError=()=>{},configLoader}) {
  let config;
  try {config=await (configLoader?configLoader():fetch(new URL("./standalone-party-config.json",import.meta.url)).then(r=>r.json()));}
  catch{return null;}
  if(config?.enabled!==true)return null;
  try{partyServerURL(config.serverUrl);}catch{return null;}
  let client=null,room=null,opened=false,destroyed=false,starting=false,busy=false,code="",error="",connection="connecting";
  const button=document.createElement("button");button.id="town-party";button.type="button";button.className="ro-btn";button.textContent="組隊";
  actions.insertBefore(button,actions.querySelector("#town-exit"));
  actions.classList.add("has-party");
  button.onclick=()=>{opened=true;render();};
  const closeDialog=()=>{opened=false;hideDialog();};
  const updateButton=()=>{button.textContent=room?`組隊 ${room.members.length}/${PARTY_LIMIT}`:"組隊";};
  function showFailure(reason){error=partyErrorText(reason);if(!destroyed)render();else onError(error);}
  async function enter(join){
    if(busy||client)return;
    busy=true;error="";render();
    try{
      const next=await openParty({serverUrl:config.serverUrl,profile:profile(),code:join?code:null,trip:PARTY_DEFAULT_TRIP,
        onRoom:value=>{room=value;updateButton();render();},
        onStatus:value=>{connection=value;render();},onError:showFailure,
        onStart:value=>{
          if(destroyed||starting)return;
          const blocked=canStart(value.trip);
          if(blocked){error=blocked;client?.close();client=null;room=null;updateButton();render();return;}
          starting=true;opened=false;hideDialog();onStart(client,value);
        },
      });
      if(destroyed){next.close();return;}
      client=next;room=next.room;updateButton();
    }catch(reason){showFailure(reason.message);}
    finally{busy=false;render();}
  }
  function leave(){client?.close();client=null;room=null;error="";updateButton();render();}
  function render(){
    if(destroyed||!opened)return;
    const focus=optionsRoot()?.querySelector(":focus")?.dataset.partyAction;
    let html,buttons;
    if(!room){
      html=`<div class="standalone-party"><p>三人組隊前往普隆德拉原野。建立隊伍後，把房號告訴隊友。</p><label for="party-room-code">房號</label><input id="party-room-code" class="ro-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${escape(code)}"><p class="party-note">各自使用目前選擇的角色，戰利品在結算後存入本機。</p>${busy?'<p role="status">正在加入隊伍…</p>':""}${error?`<p class="error" role="alert">${escape(error)}</p>`:""}</div>`;
      buttons=[{label:"建立隊伍",primary:true,key:"create",run:()=>enter(false)},{label:"加入隊伍",key:"join",run:()=>enter(true)},{label:"返回南門",key:"close",run:closeDialog}];
    }else{
      const me=room.members.find(member=>member.mid===client?.me),leader=room.leader===client?.me;
      const blocked=canStart(room.trip),ready=room.members.length>=2&&room.members.every(member=>member.online&&member.ready);
      const rows=Array.from({length:PARTY_LIMIT},(_,index)=>{
        const member=room.members[index];
        return member?`<li><strong>${escape(member.name)}${member.mid===room.leader?' <small>隊長</small>':""}</strong><span>${!member.online?"重新連線中":member.ready?"已準備":"尚未準備"}</span></li>`:'<li class="party-empty"><span>等待隊員加入</span></li>';
      }).join("");
      html=`<div class="standalone-party"><label for="party-current-code">隊伍房號</label><input id="party-current-code" class="ro-input" value="${escape(room.code)}" readonly><p><strong>普隆德拉原野</strong> · 一般難度</p><ul class="party-members">${rows}</ul><p class="party-note" role="status">${connection==="online"?"全員準備後，由隊長出發。":"戰鬥連線中斷，正在重連…"}</p>${blocked?`<p class="error">${escape(blocked)}</p>`:""}${error?`<p class="error" role="alert">${escape(error)}</p>`:""}</div>`;
      buttons=[{label:me?.ready?"取消準備":"準備",primary:!me?.ready,key:"ready",disabled:connection!=="online"||!!blocked,
        run:()=>{const ready=!me?.ready;client.setProfile(profile());client.ready(ready);}},
        ...leader?[{label:"出發",primary:true,key:"start",disabled:!ready||connection!=="online",run:()=>client.start()}]:[],
        {label:"離開隊伍",key:"leave",run:leave},{label:"返回南門",key:"close",run:closeDialog}];
    }
    showDialog("三人組隊",html,buttons);
    const input=dialogRoot()?.querySelector("#party-room-code");
    if(input){input.disabled=busy;input.oninput=()=>{code=input.value.trim().toUpperCase();};input.onkeydown=event=>{if(event.key==="Enter"){event.preventDefault();code=input.value.trim().toUpperCase();void enter(true);}};}
    const current=dialogRoot()?.querySelector("#party-current-code");if(current)current.onclick=()=>current.select();
    for(const [index,node]of [...(optionsRoot()?.querySelectorAll("button")??[])].entries()){
      node.dataset.partyAction=buttons[index].key;node.disabled=busy||buttons[index].disabled===true;
      node.classList.add("party-action");node.classList.toggle("party-primary",buttons[index].primary===true);
      if(focus===buttons[index].key&&!node.disabled)node.focus();
    }
  }
  return Object.freeze({
    editingCharacter(){if(client&&room?.phase==="lobby")client.ready(false);},
    destroy(){destroyed=true;button.remove();actions.classList.remove("has-party");if(!starting)client?.close();},
  });
}
