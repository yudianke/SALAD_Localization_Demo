import test from 'node:test';
import assert from 'node:assert/strict';
import {evadePosition,CHASE_SECONDS,mountDecision} from '../dist/decision.js';
import {drivingShot,DRIVE_SHOTS} from '../dist/cinematics.js';
import {candidateOrder,MEMORY_LABELS} from '../dist/retrieval.js';
import {RoadWorld} from '../dist/world.js';
import {LESSONS,lessonCamera} from '../dist/lesson-scenes.js';
import {Vector3} from 'three';

test('six unique memories include a convincing false tower and a different-view true tower',()=>{
  for(const method of ['netvlad','salad'])assert.equal(new Set(candidateOrder(method)).size,6);
  assert.equal(MEMORY_LABELS.length,6);assert.equal(candidateOrder('netvlad')[0],3);assert.equal(candidateOrder('salad')[0],1);
  const day=RoadWorld.prototype.photoCamera(1,false),night=RoadWorld.prototype.photoCamera(1,true),decoy=RoadWorld.prototype.photoCamera(3,false);
  assert.ok(day.quaternion.angleTo(night.quaternion)>.8);assert.ok(decoy.quaternion.angleTo(night.quaternion)<.01);
});
test('chase always moves into the arena, and its duration is bounded',()=>{
  assert.ok(CHASE_SECONDS>=2&&CHASE_SECONDS<=5);
  for(const width of [300,900])for(const x of [0,150,900]){
    const p=evadePosition({x,y:65},{width,height:132},{width:210,height:46},{x:10,y:36});
    assert.ok(p.x>=8&&p.x+210<=width-8);assert.ok(p.y>=8&&p.y+46<=124);
  }
});
test('cinematic driving has five distinct safe camera types and a fixed street camera',()=>{
  assert.equal(DRIVE_SHOTS.length,5);
  for(let i=0;i<5;i++)for(const heading of [0,Math.PI]){const shot=drivingShot(i,20,10,.5,heading);assert.ok(Math.abs(shot.position[0])<10);assert.ok(shot.position[1]>1);assert.ok(shot.position.every(Number.isFinite));}
  assert.deepEqual(drivingShot(2,20,10,.2).position,drivingShot(2,30,10,.8).position);
});
test('four animated lessons cover the requested changes without asserting measured model accuracy',()=>{
  assert.deepEqual(LESSONS.map(x=>x.id),['occlusion','lighting','season','aliasing']);
  for(const lesson of LESSONS){assert.equal(lesson.phases.length,3);assert.ok(lesson.line.length>30);assert.ok(!/\d+%/.test(lesson.line));}
});

test('wide and narrow lesson framing contains both streets and the distinguishing neighbours',()=>{
  for(const aspect of [1280/720,390/844,833/1021]){
    const camera=lessonCamera(3,1,false,aspect);
    for(const [x,y,z] of [[-14,0,2],[-14,4,2],[36,0,1],[36,4,1],[0,12,-1.5],[24,12,-1.5]]){
      const point=new Vector3(160+x,y,z).project(camera);
      assert.ok(Math.abs(point.x)<.95,`cropped neighbour at ${aspect}: ${point.x}`);
      assert.ok(point.y>-.5&&point.y<.78,`scene overlaps caption or title: ${point.y}`);
    }
  }
});

test('decision chase waits for game time, allows keyboard and touch, and disposes input',()=>{
  const originalWindow=globalThis.window,listeners=new Set();
  globalThis.window={addEventListener:(_type,fn)=>listeners.add(fn),removeEventListener:(_type,fn)=>listeners.delete(fn)};
  const fixture=(reduced=false)=>{
    let now=0,commits=0;
    const hint={textContent:''},arena={dataset:{},querySelector:()=>hint,getBoundingClientRect:()=>({left:0,top:0,width:400,height:132})};
    const button={style:{},attributes:{},classList:{add(){}},setAttribute(k,v){this.attributes[k]=v;},matches:()=>false,getBoundingClientRect:()=>({left:180,top:36,width:210,height:46})};
    const control=mountDecision(arena,button,{clock:()=>now,reduced,commit:()=>commits++});
    return {arena,button,control,time:t=>now=t,commits:()=>commits};
  };
  try{
    const f=fixture();f.arena.onpointermove({pointerType:'mouse',clientX:280,clientY:60});
    assert.equal(f.arena.dataset.state,'chasing');
    f.time(CHASE_SECONDS-.01);f.control.update();assert.equal(f.button.attributes['aria-disabled'],'true');
    for(let i=0;i<100;i++)f.control.update();assert.equal(f.arena.dataset.state,'chasing','paused game time does not finish chase');
    f.time(CHASE_SECONDS);f.control.update();f.button.onclick({});assert.equal(f.commits(),1);assert.equal(listeners.size,0);assert.equal(f.button.onclick,null);
    for(const mode of ['keyboard','touch','reduced']){
      const a=fixture(mode==='reduced');
      if(mode==='keyboard')a.button.onkeydown({key:'Enter'});
      if(mode==='touch')a.button.onpointerdown({pointerType:'touch'});
      assert.equal(a.button.attributes['aria-disabled'],'false');a.button.onclick({});assert.equal(a.commits(),1);
    }
    const cancelled=fixture();cancelled.control.dispose();cancelled.time(100);cancelled.control.update();assert.equal(cancelled.commits(),0);assert.equal(listeners.size,0);
  }finally{globalThis.window=originalWindow;}
});
