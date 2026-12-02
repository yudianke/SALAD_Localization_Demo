import test from 'node:test';
import assert from 'node:assert/strict';
import {constrainPhoto,roadChunkZ,menuShot,frameFov} from '../dist/cinematics.js';
import {Soundscape} from '../dist/audio.js';

test('road chunks move continuously near the camera, and recycle only beyond the visible street',()=>{
  for(const travel of [0,95.99,340,575.99,1151.99,1000000]){
    const positions=Array.from({length:12},(_,i)=>roadChunkZ(i,travel)).sort((a,b)=>a-b);
    for(let i=1;i<positions.length;i++)assert.ok(Math.abs(positions[i]-positions[i-1]-96)<1e-7);
    for(let i=0;i<12;i++){
      const before=roadChunkZ(i,travel),after=roadChunkZ(i,travel+.1);
      if(Math.abs(after-before)>.11)assert.ok(before>575&&after<-575);
      else assert.ok(Math.abs(after-before-.1)<1e-7);
    }
  }
});

test('film camera starts safely, including an initial animation timestamp before construction',()=>{
  for(const time of [-.01,0,7.99,8,39.99,40,1000000]){
    const shot=menuShot(time);assert.equal(shot.position.length,3);assert.ok(shot.progress>=0&&shot.progress<1);
  }
  assert.notEqual(menuShot(0).name,menuShot(8).name);
});

test('photo controls remain bounded and inset viewfinder preserves its intended field of view',()=>{
  assert.deepEqual(constrainPhoto({yaw:100,pitch:-100,fov:100}),{yaw:.22,pitch:-.12,fov:58});
  assert.deepEqual(constrainPhoto({yaw:-100,pitch:100,fov:-100}),{yaw:-.22,pitch:.12,fov:38});
  for(const [frame,viewport] of [[417,1021],[346,720]]){
    const expanded=frameFov(48,frame,viewport);
    const recovered=2*Math.atan(Math.tan(expanded*Math.PI/360)*frame/viewport)*180/Math.PI;
    assert.ok(Math.abs(recovered-48)<1e-8);
  }
});

test('encounter music cuts, pause preserves cues, and next-click stop clears alert',async()=>{
  const originalAudio=globalThis.Audio,originalDocument=globalThis.document;
  class Media {
    constructor(){this.dataset={};this.paused=true;this.currentTime=0;}
    play(){this.paused=false;return Promise.resolve();}
    pause(){this.paused=true;}
  }
  globalThis.Audio=Media;globalThis.document={body:{append(){}}};
  try{
    const sound=new Soundscape();sound.enabled=true;
    sound.setScene('lost');assert.equal(sound.tracks.lost.paused,false);
    sound.setScene('encounter');assert.equal(sound.tracks.lost.paused,true);assert.equal(sound.tracks.nightcall.paused,true);
    const laugh=sound.playEffect('laugh');sound.tracks.laugh.onended();await laugh;
    assert.equal(sound.effect,null);
    const alert=sound.playEffect('alert',{loop:true});sound.tracks.alert.currentTime=1.2;
    sound.setPaused(true);assert.equal(sound.tracks.alert.paused,true);assert.equal(sound.tracks.alert.currentTime,1.2);
    sound.setPaused(false);assert.equal(sound.tracks.alert.paused,false);
    sound.stopEffect();await alert;assert.equal(sound.tracks.alert.paused,true);assert.equal(sound.tracks.alert.currentTime,0);
    sound.reset();assert.equal(sound.tracks.nightcall.paused,false);assert.equal(sound.effect,null);
  }finally{globalThis.Audio=originalAudio;globalThis.document=originalDocument;}
});

test('stalled, rejected and failed audio resolve without trapping dialogue; pause freezes timeout',async()=>{
  const originalAudio=globalThis.Audio,originalDocument=globalThis.document;
  class Media {
    constructor(){this.dataset={};this.duration=2;this.paused=true;this.currentTime=0;}
    play(){this.paused=false;return Promise.resolve();}
    pause(){this.paused=true;}
  }
  globalThis.Audio=Media;globalThis.document={body:{append(){}}};
  const sound=new Soundscape();
  try{
    let completed=false;const stalled=sound.playEffect('laugh').then(()=>completed=true);
    sound.setPaused(true);sound.checkEffect(20);await Promise.resolve();assert.equal(completed,false);
    sound.setPaused(false);sound.checkEffect(5.1);await stalled;assert.equal(sound.tracks.laugh.dataset.cueState,'timeout');
    sound.tracks.laugh.play=()=>Promise.reject(Object.assign(new Error('aborted'),{name:'AbortError'}));
    await sound.playEffect('laugh');assert.equal(sound.tracks.laugh.dataset.cueState,'failed');
    const failed=sound.playEffect('ignition');sound.tracks.ignition.onerror();await failed;assert.equal(sound.effect,null);
    let rejectOld;sound.tracks.laugh.play=()=>new Promise((_,reject)=>rejectOld=reject);
    const old=sound.playEffect('laugh');const current=sound.playEffect('alert',{loop:true});
    rejectOld(Object.assign(new Error('old playback aborted'),{name:'AbortError'}));await old;await Promise.resolve();assert.equal(sound.effect,'alert');
    sound.stopEffect();await current;
  }finally{sound.stopEffect();globalThis.Audio=originalAudio;globalThis.document=originalDocument;}
});

test('camera uses the provided MP3 and obeys mute, pause and repeat playback',async()=>{
  const originalAudio=globalThis.Audio,originalDocument=globalThis.document;
  class Media {
    constructor(src){this.src=src;this.dataset={};this.paused=true;this.currentTime=0;}
    play(){this.paused=false;return Promise.resolve();}
    pause(){this.paused=true;}
  }
  globalThis.Audio=Media;globalThis.document={body:{append(){}}};
  const sound=new Soundscape(),camera=sound.tracks['flash-camera'];
  try{
    assert.equal(camera.src,'./assets/audio/flash-camera.mp3');assert.equal(camera.preload,'auto');
    const muted=sound.shutter();assert.equal(camera.muted,true);assert.equal(camera.loop,false);camera.onended();await muted;
    sound.enabled=true;const first=sound.shutter();assert.equal(camera.muted,false);camera.currentTime=.4;
    sound.setPaused(true);assert.equal(camera.paused,true);assert.equal(camera.currentTime,.4);
    sound.setPaused(false);assert.equal(camera.paused,false);
    const second=sound.shutter();await first;assert.equal(camera.currentTime,0);assert.equal(camera.paused,false);
    camera.onended();await second;assert.equal(sound.effect,null);
  }finally{sound.stopEffect();globalThis.Audio=originalAudio;globalThis.document=originalDocument;}
});
