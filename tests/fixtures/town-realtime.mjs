import {WebSocketServer} from "ws";

// Isolated Supabase-shaped transport: the actual town network, crypto and UI run
// in the browsers, while no test messages can reach real south-gate players.
export async function townRealtimeFixture() {
  const server=new WebSocketServer({host:"127.0.0.1",port:0}),packets=[];
  await new Promise(resolve=>server.once("listening",resolve));
  const sockets=new Set(),presence=new Map();
  function sync(room){
    const state={};for(const entry of presence.values())if(entry.room===room)state[entry.data.id]=[entry.data];
    for(const socket of sockets)if(socket.channels.has(room))socket.send(JSON.stringify({name:room,type:"presence",event:"sync",state}));
  }
  server.on("connection",socket=>{
    sockets.add(socket);socket.channels=new Set();
    socket.on("message",raw=>{
      const value=JSON.parse(raw);
      if(value.op==="subscribe"){socket.channels.add(value.name);socket.send(JSON.stringify({op:"subscribed",name:value.name}));}
      if(value.op==="track"){presence.set(socket,{room:value.name,data:value.data});sync(value.name);}
      if(value.op==="send"){
        packets.push(value);
        for(const other of sockets)if(other!==socket&&other.channels.has(value.name))other.send(JSON.stringify({name:value.name,type:"broadcast",event:value.event,payload:value.payload}));
      }
    });
    socket.on("close",()=>{const entry=presence.get(socket);sockets.delete(socket);presence.delete(socket);if(entry)sync(entry.room);});
  });
  const address=`ws://127.0.0.1:${server.address().port}`;
  const vendorSource=`export function createClient(){
    const socket=new WebSocket(${JSON.stringify(address)}),channels=new Map();
    const ready=new Promise(resolve=>socket.addEventListener('open',resolve));
    const send=async value=>{await ready;if(socket.readyState===1)socket.send(JSON.stringify(value));};
    socket.addEventListener('message',event=>{const value=JSON.parse(event.data),channel=channels.get(value.name);if(!channel)return;
      if(value.op==='subscribed')channel.subscriber('SUBSCRIBED');
      else {if(value.state)channel.state=value.state;for(const handler of channel.handlers)if(handler.type===value.type&&handler.event===value.event)handler.callback(value);}
    });
    return {channel(name){const handlers=[];return {name,handlers,state:{},on(type,{event},callback){handlers.push({type,event,callback});return this;},
      subscribe(callback){this.subscriber=callback;channels.set(name,this);void send({op:'subscribe',name});return this;},presenceState(){return this.state;},
      async track(data){await send({op:'track',name,data});return 'ok';},
      async send({event,payload}){await send({op:'send',name,event,payload});return 'ok';},
      async httpSend(event,payload){await send({op:'send',name,event,payload});return {success:true};}
    };},async removeChannel(){},async removeAllChannels(){channels.clear();socket.close();},realtime:{disconnect(){socket.close();}}};
  }`;
  return {address,vendorSource,packets,async close(){for(const socket of sockets)socket.terminate();await new Promise(resolve=>server.close(resolve));}};
}
