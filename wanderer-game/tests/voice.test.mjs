import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {AGNES_VOICE} from '../dist/voice-manifest.js';
import {VoiceChannel,LessonNarration,dialogueVoice,lessonVoices} from '../dist/voice.js';
import {lines} from '../dist/story.js';
import {LESSONS} from '../dist/lesson-scenes.js';
import {t,setLanguage} from '../dist/i18n.js';
import {Soundscape} from '../dist/audio.js';

class Media {
  constructor(src){this.src=src;this.currentTime=0;this.duration=NaN;this.paused=true;this.dataset={};this.removed=false;}
  play(){this.paused=false;this.onplaying?.();return Promise.resolve();}
  pause(){this.paused=true;}
  remove(){this.removed=true;}
}
function fixture(){const media=[],errors=[];const voice=new VoiceChannel({createAudio:src=>{const audio=new Media(src);media.push(audio);return audio;},mount(){},onError:()=>errors.push('failed')});return {voice,media,errors};}

test('all 27 English assets match the reversed source numbers, exact subtitles and copied bytes',async()=>{
  setLanguage('en');
  const expected=[];
  for(const scene of ['encounterFirst','arrival'])lines[scene].forEach(([who,text],index)=>{if(who==='TACHYON')expected.push([`${scene}.${index}`,text]);});
  for(const lesson of LESSONS)[...lesson.phases,lesson.line].forEach((text,index)=>expected.push([`${lesson.id}.${index}`,t(text)]));
  for(const scene of ['retry','verify','avgr'])lines[scene].forEach(([who,text],index)=>{if(who==='TACHYON')expected.push([`${scene}.${index}`,text]);});
  assert.equal(Object.keys(AGNES_VOICE).length,27);
  for(const [index,[key,text]] of expected.entries()){
    const clip=AGNES_VOICE[key];assert.equal(clip.text,text);assert.equal(clip.sourceNumber,27-index);
    assert.equal(Number(clip.sourceFile.match(/^\d+/)[0]),27-index);assert.ok(clip.duration>0&&clip.duration<30);
    const bytes=await readFile(new URL('../dist/'+clip.src.split('?')[0],import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),clip.sha256);
  }
  assert.equal(dialogueVoice(lines.encounterFirst[0],'en').sourceNumber,27);
  assert.equal(dialogueVoice(lines.avgr[3],'en').sourceNumber,1);
  for(const items of Object.values(lines))for(const line of items){
    assert.equal(dialogueVoice(line,'zh'),dialogueVoice(line,'en'));
    if(line[0]==='TACHYON')assert.ok(dialogueVoice(line,'en'));else assert.equal(dialogueVoice(line,'en'),null);
  }
  for(const lesson of LESSONS)assert.deepEqual(lessonVoices(lesson.id,'zh'),lessonVoices(lesson.id,'en'));
});

test('speech pauses at its playhead, resumes without rewinding, and obeys mute mid-sentence',()=>{
  const {voice}=fixture();try{
    const handle=voice.play(AGNES_VOICE['encounterFirst.0']);assert.equal(handle.audio.muted,true);
    voice.setEnabled(true);assert.equal(handle.audio.muted,false);handle.audio.currentTime=1.25;
    voice.setPaused(true);voice.tick(60);assert.equal(handle.status,'playing');assert.equal(handle.audio.paused,true);
    voice.setPaused(false);assert.equal(handle.audio.currentTime,1.25);assert.equal(handle.audio.paused,false);
    voice.setEnabled(false);assert.equal(handle.audio.muted,true);assert.equal(handle.audio.currentTime,1.25);
    voice.stop();assert.equal(handle.audio.paused,true);assert.equal(handle.audio.removed,true);assert.equal(voice.active,null);
  }finally{voice.stop();}
});

test('skip/replay cancels old speech; stale play rejections and pause aborts cannot stop its replacement',async()=>{
  const {voice,media,errors}=fixture();let rejectOld;
  voice.createAudio=src=>{const audio=new Media(src);audio.play=()=>new Promise((_,reject)=>rejectOld=reject);media.push(audio);return audio;};
  try{
    const first=voice.play(AGNES_VOICE['encounterFirst.0']),rejectFirst=rejectOld;
    const second=voice.play(AGNES_VOICE['arrival.0']);rejectFirst(new Error('late abort'));await Promise.resolve();
    assert.equal(first.status,'stopped');assert.equal(first.audio.paused,true);assert.equal(voice.active,second);assert.deepEqual(errors,[]);
    const rejectBeforePause=rejectOld;voice.setPaused(true);voice.setPaused(false);rejectBeforePause(new Error('pause abort'));await Promise.resolve();
    assert.equal(voice.active,second);assert.deepEqual(errors,[]);
  }finally{voice.stop();}
});

test('audio errors, rejection and stalls release speech without hanging the lesson',async()=>{
  const {voice,errors}=fixture();try{
    let handle=voice.play(AGNES_VOICE['occlusion.0']);handle.audio.onerror();assert.equal(handle.status,'failed');
    voice.createAudio=src=>{const audio=new Media(src);audio.play=()=>Promise.reject(new Error('denied'));return audio;};
    handle=voice.play(AGNES_VOICE['occlusion.1']);await Promise.resolve();assert.equal(handle.status,'failed');
    voice.createAudio=src=>new Media(src);handle=voice.play(AGNES_VOICE['occlusion.2']);voice.tick(5.1);assert.equal(handle.status,'failed');
    assert.equal(errors.length,3);assert.equal(voice.active,null);
  }finally{voice.stop();}
});

test('lesson animation follows actual speech playheads and holds the final scene during explanation',()=>{
  const {voice,media}=fixture();let now=0;
  const narration=new LessonNarration({clips:lessonVoices('season','en'),voice,clock:()=>now});
  try{
    assert.equal(narration.update().animation,0);now=100;assert.equal(narration.update().animation,0,'loading must not outrun speech');
    for(let step=0;step<4;step++){
      const handle=narration.handle;handle.audio.duration=handle.clip.duration;handle.audio.currentTime=handle.clip.duration/2;
      const state=narration.update();assert.equal(state.step,step);
      if(step===0)assert.equal(state.animation,.14);if(step===1)assert.equal(state.animation,.5);if(step===3)assert.equal(state.animation,1);
      const pausedState=narration.update();voice.setPaused(true);assert.deepEqual(narration.update(),pausedState);voice.setPaused(false);
      handle.audio.onended();narration.update();now+=.26;narration.update();
      assert.ok(media.filter(audio=>!audio.paused).length<=1);
    }
    assert.equal(narration.state.complete,true);assert.equal(narration.state.progress,1);assert.equal(narration.state.animation,1);
  }finally{narration.dispose();voice.stop();}
});

test('failed lesson clip uses remaining subtitle time and disposal cannot cancel a newer lesson',()=>{
  const {voice}=fixture();let now=0;
  const narration=new LessonNarration({clips:lessonVoices('occlusion','en'),voice,clock:()=>now});
  try{
    narration.handle.audio.currentTime=1;narration.handle.audio.onerror();const start=narration.update();
    assert.ok(start.animation>0&&start.animation<.28);assert.deepEqual(narration.update(),start);
    now=10;narration.update();now+=.26;assert.equal(narration.update().step,1);
    const next=new LessonNarration({clips:lessonVoices('lighting','en'),voice,clock:()=>now});
    narration.dispose();assert.equal(voice.active,next.handle);next.dispose();assert.equal(voice.active,null);
  }finally{voice.stop();}
});

test('returning to menu cancels narration while preserving the independent effects channel',()=>{
  const originalAudio=globalThis.Audio,originalDocument=globalThis.document;
  globalThis.Audio=Media;globalThis.document={body:{append(){}}};
  const sound=new Soundscape();try{
    sound.playEffect('alert',{loop:true});const speech=sound.voice.play(AGNES_VOICE['arrival.0']);
    sound.setPaused(true);assert.equal(speech.audio.paused,true);assert.equal(sound.tracks.alert.paused,true);
    sound.setPaused(false);assert.equal(speech.audio.paused,false);assert.equal(sound.tracks.alert.paused,false);
    sound.voice.stop();assert.equal(sound.effect,'alert');
    sound.voice.play(AGNES_VOICE['arrival.1']);sound.reset();assert.equal(sound.voice.active,null);assert.equal(sound.effect,null);
  }finally{sound.voice.stop();sound.stopEffect();globalThis.Audio=originalAudio;globalThis.document=originalDocument;}
});
