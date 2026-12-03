import test from 'node:test';
import assert from 'node:assert/strict';
import {CHASE_SECONDS,chaseSpeed,evadePosition,mountDecision} from '../dist/decision.js';

test('escape speed increases continuously as the pointer approaches',()=>{
  assert.equal(CHASE_SECONDS,6);
  const speeds=[500,320,240,160,80,0].map(chaseSpeed);
  assert.equal(speeds[0],speeds[1]);
  for(let i=2;i<speeds.length;i++)assert.ok(speeds[i]>speeds[i-1]);
  const origin={x:500,y:300,vx:1,vy:0},bounds={width:1280,height:720},button={width:210,height:48};
  const near=evadePosition({x:500,y:320},bounds,button,origin),far=evadePosition({x:0,y:0},bounds,button,origin);
  assert.ok(Math.hypot(near.x-origin.x,near.y-origin.y)>5*Math.hypot(far.x-origin.x,far.y-origin.y));
});

test('escape stays on screen without corner teleports and can leave the footer',()=>{
  for(const bounds of [{width:390,height:844},{width:1280,height:720},{width:2496,height:1173}]){
    const button={width:210,height:48};let p={x:bounds.width-250,y:bounds.height-110,vx:-.8,vy:-.6},minY=p.y;
    for(let frame=0;frame<600;frame++){
      const next=evadePosition({x:p.x+180,y:p.y+48},bounds,button,p,1/60,frame/60);
      assert.ok(next.x>=16&&next.x+button.width<=bounds.width-16);
      assert.ok(next.y>=80&&next.y+button.height<=bounds.height-16);
      assert.ok(Math.hypot(next.x-p.x,next.y-p.y)<=15.01,'a frame never teleports to a distant corner');
      minY=Math.min(minY,next.y);p=next;
    }
    assert.ok(minY<bounds.height/2,'button reaches beyond the original footer');
  }
});

function fixture(reduced=false,initialPointer=null){
  let now=0,commits=0,paused=false;
  const originalWindow=globalThis.window,originalDocument=globalThis.document,listeners=new Map();
  const element=()=>({style:{},dataset:{},attributes:{},children:[],hidden:false,className:'',classes:new Set(),
    classList:{add(...names){names.forEach(n=>this.owner.classes.add(n));},remove(...names){names.forEach(n=>this.owner.classes.delete(n));}},
    append(child){child.remove();this.children.push(child);child.parentElement=this;},
    remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(c=>c!==this);this.parentElement=null;}},
    setAttribute(k,v){this.attributes[k]=v;},focus(){this.focused=true;}
  });
  const make=()=>{const el=element();el.classList.owner=el;return el;};
  const body=make(),arena=make(),slot=make(),button=make(),hint=make(),note=make();
  arena.append(slot);slot.append(button);
  arena.querySelector=selector=>({'[data-decision-hint]':hint,'[data-decision-note]':note})[selector];
  button.getBoundingClientRect=()=>({left:button.parentElement===slot?600:Number.parseFloat(button.style.left),top:button.parentElement===slot?500:Number.parseFloat(button.style.top),width:210,height:48});
  globalThis.document={body,createElement:make};
  globalThis.window={innerWidth:1280,innerHeight:720,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
  const control=mountDecision(arena,button,{clock:()=>now,reduced,isPaused:()=>paused,initialPointer,commit:()=>commits++});
  return {arena,slot,button,body,control,listeners,commits:()=>commits,time:t=>now=t,pause:v=>paused=v,
    move(x,y){for(const fn of listeners.get('pointermove')||[])fn({pointerType:'mouse',clientX:x,clientY:y});},
    restore(){control.dispose();globalThis.window=originalWindow;globalThis.document=originalDocument;}
  };
}

test('the original button returns automatically only after six seconds of pursuit',()=>{
  const f=fixture();try{
    f.time(90);f.control.update();
    assert.equal(f.button.attributes['aria-disabled'],'true');assert.equal(f.arena.dataset.state,'waiting');
    f.move(0,0);assert.equal(f.arena.dataset.state,'waiting');
    f.move(650,510);assert.equal(f.arena.dataset.state,'chasing');assert.equal(f.body.children.length,1);
    assert.notEqual(f.button.parentElement,f.slot,'runner is outside the clipped console');
    f.time(95.99);f.control.update();assert.equal(f.arena.dataset.state,'chasing');
    f.button.onclick({detail:1});assert.equal(f.commits(),0);
    f.time(96);f.control.update();assert.equal(f.arena.dataset.state,'ready');
    assert.equal(f.button.parentElement,f.slot);assert.equal(f.body.children.length,0);
    assert.equal(f.slot.children.length,1,'returns the same button, without creating a recall button');
    assert.equal(f.button.attributes['aria-disabled'],'false');
    assert.equal(f.button.style.left,'');assert.equal(f.button.style.top,'');
    f.button.onclick({detail:1});assert.equal(f.commits(),1);assert.equal(f.button.onclick,null);
    assert.ok([...f.listeners.values()].every(set=>set.size===0));
  }finally{f.restore();}
});

test('the reveal click and incidental pointer drift cannot immediately trigger pursuit',()=>{
  const f=fixture(false,{x:620,y:510});try{
    f.time(30);f.control.update();assert.equal(f.arena.dataset.state,'waiting');
    f.move(620,510);f.move(640,520);f.move(660,510);
    assert.equal(f.arena.dataset.state,'waiting','even a nearby button waits for deliberate travel');
    assert.equal(f.body.children.length,0);
    f.move(680,510);assert.equal(f.arena.dataset.state,'chasing');
    f.time(35.99);f.control.update();assert.equal(f.arena.dataset.state,'chasing');
    f.time(36);f.control.update();assert.equal(f.arena.dataset.state,'ready');
  }finally{f.restore();}
});

test('paused game freezes pursuit, resize preserves its timer, and cancellation removes the floating button',()=>{
  const f=fixture();try{
    f.pause(true);f.move(650,510);assert.equal(f.arena.dataset.state,'waiting');
    f.pause(false);f.move(650,510);f.time(2);f.control.update();
    const position={...f.button.style};f.pause(true);
    for(let i=0;i<100;i++)f.control.update();
    assert.deepEqual(f.button.style,position);assert.equal(f.arena.dataset.state,'chasing');
    window.innerWidth=390;window.innerHeight=400;
    for(const fn of f.listeners.get('resize'))fn();
    assert.ok(Number.parseFloat(f.button.style.left)+210<=374);
    f.pause(false);f.time(5.99);f.control.update();assert.equal(f.arena.dataset.state,'chasing');
    f.time(6);f.control.update();assert.equal(f.arena.dataset.state,'ready');
    f.control.dispose();assert.equal(f.body.children.length,0);
    f.time(100);f.control.update();assert.equal(f.commits(),0);
    assert.ok([...f.listeners.values()].every(set=>set.size===0));
  }finally{f.restore();}
});

test('keyboard, touch and reduced motion unlock the original button after six seconds',()=>{
  for(const mode of ['keyboard','touch','reduced']){
    const f=fixture(mode==='reduced');try{
      if(mode==='keyboard')f.button.onkeydown({key:'Enter',preventDefault(){}});
      if(mode==='touch')f.button.onpointerdown({pointerType:'touch'});
      if(mode==='reduced')f.button.onclick({detail:1});
      assert.equal(f.arena.dataset.state,'chasing');assert.equal(f.body.children.length,0);
      f.time(5.99);f.control.update();assert.equal(f.arena.dataset.state,'chasing');
      f.button.onclick({detail:0});assert.equal(f.commits(),0);
      f.time(6);f.control.update();assert.equal(f.arena.dataset.state,'ready');
      f.button.onclick({detail:0});assert.equal(f.commits(),1);
    }finally{f.restore();}
  }
});
