import {t} from './i18n.js';
import {VoiceChannel} from './voice.js';
// User-provided local media. Music, engine and dialogue cues use separate channels.
export class Soundscape {
  constructor(){
    this.enabled=false;this.paused=false;this.context=null;this.scene='menu';this.effect=null;this.effectDone=null;this.tracks={};
    this.voice=new VoiceChannel({onError:()=>this.onError?.(t('配音暂不可用，字幕和教学会继续。'))});
    for(const name of ['nightcall','lost','engine','laugh','alert','ignition','flash-camera']){const a=new Audio(`./assets/audio/${name}.mp3`);a.preload=['laugh','alert','ignition','flash-camera'].includes(name)?'auto':'metadata';a.loop=['nightcall','lost','engine'].includes(name);a.muted=true;a.hidden=true;a.dataset.track=name;document.body.append(a);this.tracks[name]=a;}
    this.tracks.nightcall.volume=.32;this.tracks.lost.volume=.32;this.tracks.engine.volume=.14;this.tracks.laugh.volume=.8;this.tracks.alert.volume=.46;this.tracks.ignition.volume=.3;this.tracks['flash-camera'].volume=.7;
  }
  async enable(){
    if(!this.context){const Context=window.AudioContext||window.webkitAudioContext;if(Context){this.context=new Context();this.master=this.context.createGain();this.master.gain.value=.18;this.master.connect(this.context.destination);}}
    await this.context?.resume();this.enabled=true;this.voice.setEnabled(true);for(const a of Object.values(this.tracks))a.muted=false;if(this.customMusic)this.customMusic.muted=false;
    if(this.context)this.master.gain.setTargetAtTime(.18,this.context.currentTime,.05);this.sync();return true;
  }
  mute(){this.enabled=false;this.voice.setEnabled(false);for(const a of Object.values(this.tracks))a.muted=true;if(this.customMusic)this.customMusic.muted=true;if(this.context)this.master.gain.setTargetAtTime(0,this.context.currentTime,.04);}
  play(a){
    if(this.paused)return;const effectId=this.effectId;
    const failed=error=>{if(a===this.tracks[this.effect]&&effectId===this.effectId){a.dataset.lastError=error.message;this.stopEffect('failed');this.onError?.(t("音效未能播放，剧情将继续。"));}else if(error.name!=='AbortError')this.onError?.(t("音频未能播放，请检查浏览器声音权限。"));};
    try{a.play()?.catch(failed);}catch(error){failed(error);}
  }
  stop(a,reset=true){a.pause();if(reset&&a.currentTime>0)a.currentTime=0;}
  setScene(scene){this.scene=scene;this.sync();}
  sync(){
    const menu=this.scene==='menu',lost=this.scene==='lost',ending=['ending','exit'].includes(this.scene);
    for(const [name,wanted] of [['nightcall',menu&&!this.customMusic],['lost',lost],['engine',!ending]]){const a=this.tracks[name];if(!wanted)this.stop(a);else if(!this.paused&&this.enabled)this.play(a);}
    if(this.customMusic){if(menu&&!this.paused&&this.enabled)this.play(this.customMusic);else this.stop(this.customMusic);}
    if(this.effect&&!this.paused)this.play(this.tracks[this.effect]);
  }
  setPaused(value){this.paused=value;this.voice.setPaused(value);if(value){for(const a of Object.values(this.tracks))a.pause();this.customMusic?.pause();}else this.sync();}
  playEffect(name,{loop=false}={}){
    this.stopEffect();const a=this.tracks[name];if(!a)return Promise.resolve();this.effect=name;this.effectId=(this.effectId||0)+1;const id=this.effectId;if(a.currentTime>0)a.currentTime=0;a.loop=loop;a.muted=!this.enabled;a.dataset.cueState='pending';delete a.dataset.lastError;
    return new Promise(resolve=>{
      this.effectDone=resolve;this.effectElapsed=0;
      a.onended=()=>{if(this.effectId===id)this.stopEffect('ended');};
      a.onerror=()=>{if(this.effectId===id){a.dataset.lastError=a.error?.message||'media error';this.stopEffect('failed');this.onError?.(t("音效加载失败，剧情将继续。"));}};
      a.onplaying=()=>{a.dataset.cueState='playing';};
      // Some media backends can abort/stall without delivering ended. A short
      // effect must never permanently lock the story; pause freezes this clock.
      this.effectTimer=setInterval(()=>this.checkEffect(.1),100);this.play(a);
    });
  }
  checkEffect(dt){
    if(!this.effect||this.paused)return;const a=this.tracks[this.effect];this.effectElapsed+=dt;
    if(a.loop)return;
    if(a.ended){this.stopEffect('ended');return;}
    const duration=Number.isFinite(a.duration)?a.duration:7;
    if(this.effectElapsed>duration+3){this.stopEffect('timeout');this.onError?.(t("音效播放中断，已继续剧情。"));}
  }
  stopEffect(reason='stopped'){
    clearInterval(this.effectTimer);this.effectTimer=null;
    const done=this.effectDone;this.effectDone=null;const name=this.effect;this.effect=null;
    if(name){const a=this.tracks[name];a.onended=null;a.onerror=null;a.onplaying=null;a.dataset.cueState=reason;this.stop(a);}
    done?.();
  }
  reset(){this.voice.stop();this.stopEffect();for(const a of Object.values(this.tracks))this.stop(a);this.scene='menu';this.setPaused(false);}
  update(driving){this.tracks.engine.volume=this.voice.active?.025:this.scene==='encounter'?.035:driving?.2:.075;this.tracks.engine.playbackRate=driving?1:.8;}
  tone(f,d=.1,type='sine',volume=.15){if(!this.enabled||!this.context||this.paused)return;const c=this.context,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(0,c.currentTime);g.gain.linearRampToValueAtTime(volume,c.currentTime+.015);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+d);o.connect(g);g.connect(this.master);o.start();o.stop(c.currentTime+d+.02);}
  click(){this.tone(520,.05,'triangle',.1);}
  shutter(){return this.playEffect('flash-camera');}
  success(){[440,554.37,659.25].forEach((n,i)=>setTimeout(()=>this.tone(n,.35,'sine',.2),i*95));}
  importMusic(file){if(this.customMusic){this.customMusic.pause();URL.revokeObjectURL(this.customMusic.src);}this.customMusic=new Audio(URL.createObjectURL(file));this.customMusic.loop=true;this.customMusic.volume=.32;this.customMusic.muted=!this.enabled;this.sync();}
}
