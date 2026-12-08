// The same native controller and DOM used by south-gate chat, with a private
// history and party-only transport. Restore the DOM before returning to town.
export function createNativePartyChat({createChat,send,releaseKeys,formatEmote,root=document.getElementById("lobby-chat"),toggle=document.getElementById("chat-toggle"),hud=document.getElementById("hud")}) {
  const placements=[root,toggle].map(node=>({node,parent:node.parentNode,next:node.nextSibling}));
  const originalTop=root.style.top;
  for(const {node} of placements)hud.append(node);
  let composing=false,disposed=false,online=false;
  const chat=createChat({
    send(_channel,text){
      const sent=!composing&&online&&send(text);
      if(sent)chat.input.blur();
      return sent;
    },
    emote:value=>online&&send(formatEmote(value)),
    command:()=>false,whisper:()=>false,pick(){},setLang(){},
    onFocus:releaseKeys,
  });
  chat.setParty(true);chat.selectChannel("party");
  root.style.top="auto";
  root.lang="zh-Hant";root.setAttribute("aria-label","隊伍聊天室");
  chat.input.setAttribute("aria-label","隊伍聊天訊息");
  chat.log.setAttribute("role","log");chat.log.setAttribute("aria-live","polite");
  chat.log.setAttribute("aria-label","隊伍聊天紀錄");
  const start=()=>{composing=true;},end=()=>{composing=false;};
  const submit=event=>{if(composing){event.preventDefault();event.stopImmediatePropagation();}};
  const stop=event=>event.stopPropagation();
  const keyboard=event=>{
    if(event.key!=="Enter"||chat.typing||event.target?.closest?.("input,textarea,[contenteditable=true]")||document.querySelector(".overlay:not(.hidden)"))return;
    event.preventDefault();chat.focus();
  };
  chat.input.addEventListener("compositionstart",start);chat.input.addEventListener("compositionend",end);
  chat.form.addEventListener("submit",submit,true);
  for(const type of ["keydown","keyup","pointerdown","pointerup"])root.addEventListener(type,stop);
  window.addEventListener("keydown",keyboard);
  const controller={
    get root(){return root;},get input(){return chat.input;},get typing(){return chat.typing;},
    open(){chat.focus();},close(){chat.input.blur();},
    add(name,text,self){chat.push({ch:"party",name,text,self});},
    system(text){chat.system(text);},
    status(value){online=value;chat.input.disabled=!value;chat.chBtn.disabled=!value;chat.emoteBtn.disabled=!value;chat.input.placeholder=value?"輸入隊伍訊息…":"隊伍重新連線中…";},
    destroy(){
      if(disposed)return;disposed=true;
      chat.input.removeEventListener("compositionstart",start);chat.input.removeEventListener("compositionend",end);
      chat.form.removeEventListener("submit",submit,true);
      for(const type of ["keydown","keyup","pointerdown","pointerup"])root.removeEventListener(type,stop);
      window.removeEventListener("keydown",keyboard);chat.destroy();
      root.removeAttribute("aria-label");
      root.style.top=originalTop;
      for(const {node,parent,next} of placements)parent.insertBefore(node,next?.parentNode===parent?next:null);
    },
  };
  controller.status(false);return controller;
}
