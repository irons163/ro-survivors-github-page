// The combat clock is independent of rendering: background tabs stop RAF, but
// still receive the room's WebSocket messages. Every wake-up consumes the same
// elapsed time, so a timer and a rendered frame cannot advance combat twice.
export function createPvpClock({tick,update,before=()=>{},running,now=()=>performance.now(),step=1/60,maxSteps=120}) {
  let last=now(),debt=0,advancing=false,destroyed=false;
  return {
    advance(){
      if(destroyed||advancing)return;
      advancing=true;
      try{
        const at=now(),elapsed=Math.max(0,(at-last)/1000),wasRunning=running();last=at;
        before();
        if(!running()){debt=0;return;}
        debt+=wasRunning?elapsed:0;
        let steps=0;
        while(debt>=step*.999&&steps<maxSteps&&running()){
          debt-=step;tick(step);steps++;
        }
        update(steps*step);
      }finally{advancing=false;}
    },
    destroy(){destroyed=true;debt=0;},
  };
}
