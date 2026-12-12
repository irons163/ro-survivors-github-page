import test from 'node:test';
import assert from 'node:assert/strict';
import {createPvpClock} from '../ro-survivors-frontend-2026-12-02/standalone-pvp-clock.js';

test('WebSocket wakes keep combat and damage advancing when rendered frames stop',()=>{
 let time=0,ticks=0,hp=100,simulation=0,synced=0;
 const clock=createPvpClock({now:()=>time,running:()=>true,tick:dt=>{ticks++;simulation+=dt;hp-=dt*10;},update:dt=>synced+=dt});
 for(let second=1;second<=5;second++){time=second*1000;clock.advance();}
 assert.equal(ticks,300);assert.ok(Math.abs(hp-50)<1e-9);assert.ok(Math.abs(simulation-5)<1e-9);assert.ok(Math.abs(synced-5)<1e-9);
 // A timer or foreground RAF waking at that same instant adds no time.
 clock.advance();assert.equal(ticks,300);
});

test('catch-up work is bounded per wake without dropping elapsed combat time',()=>{
 let time=0,ticks=0;
 const clock=createPvpClock({now:()=>time,running:()=>true,tick:()=>ticks++,update:()=>{}});
 time=5000;clock.advance();assert.equal(ticks,120);
 clock.advance();assert.equal(ticks,240);clock.advance();assert.equal(ticks,300);
});

test('preparation does not accumulate damage and a finished match stops catch-up',()=>{
 let time=0,started=false,ticks=0;
 const clock=createPvpClock({now:()=>time,running:()=>started,tick:()=>{ticks++;if(ticks===4)started=false;},update:()=>{}});
 time=120000;clock.advance();assert.equal(ticks,0);
 started=true;time+=1000;clock.advance();assert.equal(ticks,4);
 clock.destroy();started=true;time+=1000;clock.advance();assert.equal(ticks,4);
});

test('a wake-up that releases the preparation gate starts combat at that instant',()=>{
 let time=0,started=false,release=false,ticks=0;
 const clock=createPvpClock({now:()=>time,running:()=>started,before:()=>{if(release)started=true;},tick:()=>ticks++,update:()=>{}});
 time=120000;release=true;clock.advance();assert.equal(ticks,0);
 time+=1000;clock.advance();assert.equal(ticks,60);
});
