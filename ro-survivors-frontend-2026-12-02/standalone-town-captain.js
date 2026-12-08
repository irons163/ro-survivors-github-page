// A second entrance to existing expedition and party flows. The NPC is local
// map scenery, never a Presence participant or a separate copy of the rules.
export function townCaptainPosition(area){
  return area.nearest(area.spawn.x+area.cellSize*5,area.spawn.y-area.cellSize*3);
}

export function captainSoloBlock(party){
  if(party?.working)return '正在處理組隊或出發，請稍候。';
  if(party?.room)return '請先離開目前隊伍，再進行單人遠征。';
  return null;
}

export function mountTownCaptain({lobby,area,getParty,onSolo,showDialog,optionsRoot,hasNewStage=()=>false,onQuick=null,getQuick=()=>null}){
  let destroyed=false;
  const position=townCaptainPosition(area);
  const stop=()=>{lobby.keys.clear();lobby.movePath=null;lobby.talkTo=null;lobby.closeMenu();};
  function decorate(keys,disabled=[],primary=[]){
    for(const [index,button]of [...(optionsRoot()?.querySelectorAll('button')??[])].entries()){
      button.dataset.captainAction=keys[index];button.classList.add('town-captain-action');button.disabled=disabled.includes(keys[index]);button.classList.toggle('town-captain-primary',primary.includes(keys[index]));
    }
  }
  function chooseSolo(){
    if(destroyed)return;
    const party=getParty();
    if(party?.working){showDialog('遠征隊長','<p>正在處理組隊或出發，請稍候再試。</p>',[{label:'返回南門'}]);return;}
    if(party?.room){
      showDialog('單人遠征','<p>你目前已有隊伍。進行單人遠征需要先離隊，隊友不會跟隨出發。</p>',[
        {label:'留在隊伍',run:open},
        {label:'離隊並選擇單人關卡',primary:true,run:()=>{
          if(party.leave()){onSolo(()=>captainSoloBlock(getParty()));}
          else showDialog('遠征隊長','<p>隊伍正在出發，請稍候。</p>',[{label:'確定'}]);
        }},
      ]);decorate(['cancel-solo','leave-solo'],[],['leave-solo']);return;
    }
    onSolo(()=>captainSoloBlock(getParty()));
  }
  function open(){
    if(destroyed)return;stop();
    const party=getParty();party?.hide();party?.editingCharacter();
    // 快速組隊 matches players here who chose the same map and difficulty.
    const quick=onQuick&&!party?.room&&!getQuick()?.seeking;
    showDialog('遠征隊長',`<div class="town-captain-menu"><p>選擇單人遠征，或與隊友組隊遠征。</p><p>單人遠征可選擇你已解鎖的關卡、劇情與難度。</p>${quick?'<p>快速組隊：選好地圖與難度，自動和南門裡選了相同設定的玩家組隊出發。</p>':''}</div>`,[
      {label:'單人遠征',primary:!party?.room,disabled:!!party?.working,run:chooseSolo},
      {label:'組隊',primary:!!party?.room,disabled:!party||party.working,run:()=>party?.open()},
      ...quick?[{label:'快速組隊',disabled:!party||party.working,run:onQuick}]:[],
      {label:'返回南門'},
    ]);decorate(['solo','party',...quick?['quick']:[],'close'],party?.working?['solo','party','quick']:!party?['party','quick']:[],[party?.room?'party':'solo']);
  }
  lobby.addNpc('captain','npc_knight','遠征隊長','與遠征隊長交談',position.x-lobby.center.x,position.y-lobby.center.y,0,open);
  const npc=lobby.npcs.find(value=>value.id==='captain');
  const choose=event=>{
    if(event.type==='keydown'&&!['Enter',' '].includes(event.key))return;
    event.preventDefault();event.stopPropagation();lobby.moveTo(npc.x,npc.y);
  };
  if(npc){npc.label.classList.add('town-captain-name');npc.label.dataset.townCaptain='true';npc.label.setAttribute('role','button');npc.label.setAttribute('tabindex','0');npc.label.setAttribute('aria-label','與遠征隊長交談');npc.label.addEventListener('click',choose);npc.label.addEventListener('keydown',choose);}
  function refresh(){if(!destroyed)lobby.setNpcAlert('captain',hasNewStage());}
  refresh();
  return {open,refresh,destroy(){destroyed=true;npc?.label.removeEventListener('click',choose);npc?.label.removeEventListener('keydown',choose);}};
}
