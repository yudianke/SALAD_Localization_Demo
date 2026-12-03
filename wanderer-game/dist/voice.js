import {AGNES_VOICE} from './voice-manifest.js';

export function dialogueVoice(line,language){
  if(!['en','zh'].includes(language)||line?.[0]!=='TACHYON')return null;
  return Object.values(AGNES_VOICE).find(clip=>clip.text===line[1])??null;
}
export function lessonVoices(id,language){
  return ['en','zh'].includes(language)?Array.from({length:4},(_,index)=>AGNES_VOICE[`${id}.${index}`]):null;
}

// A separate speech channel: skipping a sentence must not stop music or effects.
// Each request owns its media element, so a delayed failure cannot cancel a new line.
export class VoiceChannel {
  constructor({createAudio=src=>new Audio(src),mount=audio=>document.body.append(audio),onError=()=>{}}={}){
    this.createAudio=createAudio;this.mount=mount;this.onError=onError;
    this.enabled=false;this.paused=false;this.active=null;
  }
  play(clip){
    this.stop();if(!clip)return null;
    const audio=this.createAudio(clip.src);
    audio.preload='auto';audio.hidden=true;audio.loop=false;audio.volume=.88;audio.muted=!this.enabled;
    audio.dataset.track='agnes-voice';audio.dataset.voiceId=clip.id;
    const handle={clip,audio,status:'pending',stall:0,lastPosition:0,attempt:0};
    this.active=handle;this.mount(audio);
    const finish=state=>{if(this.active===handle)this.finish(handle,state);};
    audio.onended=()=>finish('ended');audio.onerror=()=>finish('failed');
    audio.onplaying=()=>{if(this.active===handle&&!this.paused){handle.status='playing';audio.dataset.cueState='playing';}};
    audio.dataset.cueState='pending';
    this.timer=setInterval(()=>this.tick(.1),100);this.resume();return handle;
  }
  resume(){
    const handle=this.active;if(!handle||this.paused)return;
    const attempt=++handle.attempt;
    const failed=()=>{if(this.active===handle&&attempt===handle.attempt&&!this.paused)this.finish(handle,'failed');};
    try{handle.audio.play()?.catch(failed);}catch{failed();}
  }
  tick(dt){
    const handle=this.active;if(!handle||this.paused)return;
    if(handle.audio.ended){this.finish(handle,'ended');return;}
    const position=handle.audio.currentTime||0;
    handle.stall=position>handle.lastPosition+.001?0:handle.stall+dt;handle.lastPosition=position;
    // Failed/stalled speech falls back to subtitles instead of trapping a lesson.
    if(handle.stall>5)this.finish(handle,'failed');
  }
  finish(handle,state){
    clearInterval(this.timer);this.timer=null;handle.attempt++;handle.status=state;
    handle.audio.dataset.cueState=state;handle.audio.onended=handle.audio.onerror=handle.audio.onplaying=null;
    handle.audio.pause();handle.audio.remove?.();this.active=null;
    if(state==='failed')this.onError();
  }
  stop(){if(this.active)this.finish(this.active,'stopped');}
  setEnabled(value){this.enabled=value;if(this.active)this.active.audio.muted=!value;}
  setPaused(value){
    this.paused=value;
    if(value&&this.active){this.active.attempt++;this.active.audio.pause();}
    else if(!value)this.resume();
  }
}

// Three visual phases followed by an explanation over the completed scene.
// The media playhead drives animation; the supplied clock only handles short
// gaps and subtitle fallback. Both stop when the game's world clock is paused.
export class LessonNarration {
  constructor({clips,voice,clock}){
    this.clips=clips;this.voice=voice;this.clock=clock;this.step=0;this.complete=false;
    this.total=clips.reduce((sum,clip)=>sum+clip.duration+.25,0);this.begin();
  }
  begin(){this.handle=this.voice.play(this.clips[this.step]);this.finishedAt=null;this.fallbackAt=null;this.fallbackPosition=0;}
  update(){
    if(this.complete)return this.state;
    const now=this.clock(),clip=this.clips[this.step],handle=this.handle;
    let position=handle.audio.currentTime||0,ended=handle.status==='ended';
    if(handle.status==='failed'){
      if(this.fallbackAt===null){this.fallbackAt=now;this.fallbackPosition=position;}
      position=this.fallbackPosition+Math.max(0,now-this.fallbackAt);ended=position>=clip.duration;
    }
    if(ended){
      position=clip.duration;if(this.finishedAt===null)this.finishedAt=now;
      if(now-this.finishedAt>=.25){
        if(this.step===3)this.complete=true;
        else{this.step++;this.begin();return this.update();}
      }
    }
    const duration=Number.isFinite(handle.audio.duration)&&handle.audio.duration>0?handle.audio.duration:clip.duration;
    const fraction=ended?1:Math.min(1,position/duration),bounds=[0,.28,.72,1];
    const animation=this.step===3?1:bounds[this.step]+(bounds[this.step+1]-bounds[this.step])*Math.min(.999999,fraction);
    const previous=this.clips.slice(0,this.step).reduce((sum,item)=>sum+item.duration+.25,0);
    this.state={phase:Math.min(2,this.step),step:this.step,animation,progress:this.complete?1:(previous+fraction*clip.duration+(this.finishedAt===null?0:Math.min(.25,now-this.finishedAt)))/this.total,complete:this.complete};
    return this.state;
  }
  dispose(){if(this.voice.active===this.handle)this.voice.stop();}
}
