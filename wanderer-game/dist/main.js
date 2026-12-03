import {t,getLanguage,setLanguage,applyStaticLanguage} from './i18n.js';
import {websiteGuide} from './website-guide.js';
import {RoadWorld,PLACES,MEMORIES} from './world.js';
import {openRetrieval} from './retrieval.js';
import {openTeaching} from './teaching.js';
import {Soundscape} from './audio.js';
import {dialogueVoice} from './voice.js';
import {lines,roles,DialogueCursor,adaptiveDecision} from './story.js';
import {openLab,drawPairs,loadImage,escapeHTML} from './evidence.js';

const $=s=>document.querySelector(s),ui=$('#ui'),dialogue=$('#dialogue'),modal=$('#modal'),modalBody=$('#modal-body');
const world=new RoadWorld($('#world')),sound=new Soundscape();
window.gameReady=true;
let stage='menu',cursor=null,sayResolve=null,typingTimer=null,runId=0,photos=[],playerPhotos=[],nightPhoto=null,collected=0,choice=null,paused=false,toastTimer,chapterTimer,dialogueClick=null,assetsLoaded=false,activity=null;
function setActivity(next){activity?.dispose();activity=next;}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const stageSet=s=>{stage=s;document.body.dataset.stage=s;};
const toast=text=>{clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3000);};
sound.onError=toast;
function hideAlert(){sound.stopEffect();$('#alert-mark').hidden=true;document.body.dataset.cue='quiet';}
world.onFrame=()=>{activity?.update();const mark=$('#alert-mark');if(!mark.hidden){const p=world.ryanScreenPoint();mark.style.left=p.x+'px';mark.style.top=p.y+'px';mark.style.visibility=p.visible?'visible':'hidden';}$('#camera-caption').textContent=['menu','carefree'].includes(stage)?`${t("CINEMATIC / ")}${t(world.shotName||'NIGHT DRIVE')}`:'';const view=$('#photo-view');world.photoFrame=view?.getBoundingClientRect();const zoom=$('#photo-zoom');if(zoom&&document.activeElement!==zoom)zoom.value=world.photoAim.fov;};
function chapter(kicker,title){clearTimeout(chapterTimer);$('#chapter').innerHTML=`${kicker}<strong>${title}</strong>`;$('#chapter').classList.add('show');chapterTimer=setTimeout(()=>$('#chapter').classList.remove('show'),4600);}
function setSoundUI(){$('#sound').textContent=sound.enabled?t("声音 ON"):t("声音 OFF");$('#sound').setAttribute('aria-label',sound.enabled?t("关闭声音"):t("打开声音"));$('#sound').classList.toggle('sound-recommended',!sound.enabled);const hint=$('#menu-sound-hint');if(hint)hint.hidden=sound.enabled;}
async function toggleSound(){if(sound.enabled)sound.mute();else try{await sound.enable();}catch{toast(t("浏览器未能开启声音；可以静音继续游戏。"));}setSoundUI();}
$('#sound').onclick=toggleSound;
setInterval(()=>sound.update(!paused&&world.driving),180);
function sleep(ms){const generation=runId;return new Promise((resolve,reject)=>{let left=ms;const id=setInterval(()=>{if(generation!==runId){clearInterval(id);reject(new Error('cancelled'));return;}if(!paused)left-=50;if(left<=0){clearInterval(id);resolve();}},50);});}
async function cut(fn){$('#transition').classList.add('dark');await sleep(650);fn();$('#transition').classList.remove('dark');await sleep(400);}
function hud(title,subtitle){ui.innerHTML=`<div class="scene-hud"><div class="eyebrow">${world.night?t("AFTER HOURS / 23:47"):t("A VERY GOOD DAY / 10:24")}</div><h2>${title}</h2><p>${subtitle}</p></div>`;}
function album(){return `<div class="album">${playerPhotos.slice(0,collected).map((p,i)=>`<div class="album-card"><img src="${p}" alt="${t("你拍下的")}${t(PLACES[i].name)}"><span>${String(i+1).padStart(2,'0')} / ${t("YOUR MEMORY")}</span></div>`).join('')}</div>`;}
function paintDialogue(){
  if(!cursor?.current)return;
  const [who]=cursor.current;
  $('#speaker').textContent=t(who);$('#speaker-role').textContent=t(roles[who]);$('#speaker-role').hidden=!roles[who];
  $('#dialogue-text').textContent=cursor.text.slice(0,cursor.visible);
  $('#line-count').textContent=`${String(cursor.index+1).padStart(2,'0')} / ${String(cursor.items.length).padStart(2,'0')}`;
  $('#dialogue-hint').innerHTML=cursor.complete?`${t('点击或空格继续')} <b>◆</b>`:t('点击显示全部');
}
function say(items,{onFirstClick=null,focus=null,cutCamera=false,shot=null,preserveCamera=false}={}){
  dialogueClick=onFirstClick;dialogue.hidden=false;cursor=new DialogueCursor(items,getLanguage());cursor.preserveCamera=preserveCamera;if(!preserveCamera)world.directDialogue(focus||items[0][0],{force:cutCamera,index:shot});if(reduced)cursor.tick(1000);paintDialogue();clearInterval(typingTimer);
  sound.voice.play(dialogueVoice(cursor.current,cursor.language));
  typingTimer=setInterval(()=>{if(!paused&&cursor&&!cursor.complete){cursor.tick();paintDialogue();}},25);
  return new Promise(resolve=>{sayResolve=resolve;});
}
function advance(){if(paused||!cursor||dialogue.hidden)return;const click=dialogueClick;dialogueClick=null;click?.();sound.click();const result=cursor.advance();if(result==='done'){sound.voice.stop();dialogue.hidden=true;cursor=null;clearInterval(typingTimer);const resolve=sayResolve;sayResolve=null;resolve?.();}else{if(result==='next'){sound.voice.play(dialogueVoice(cursor.current,cursor.language));if(!cursor.preserveCamera)world.directDialogue(cursor.current[0]);}paintDialogue();}}
dialogue.onclick=advance;

function showMenu(){
  setActivity(null);$('#intro-title').classList.remove('visible');$('#transition').classList.remove('slow');document.body.dataset.intro='';runId++;sayResolve?.();sayResolve=null;cursor=null;dialogueClick=null;hideAlert();clearInterval(typingTimer);dialogue.hidden=true;choice=null;paused=false;world.paused=false;world.menu();sound.reset();stageSet('menu');$('#pause').hidden=true;$('#chapter').classList.remove('show');$('#transition').classList.remove('dark');
  renderMenu();
}

function renderMenu(){
  applyStaticLanguage(document);
  ui.innerHTML=`<section class="menu"><aside id="menu-sound-hint" class="menu-sound-hint"><span aria-hidden="true">↗</span><strong>${t("建议开启声音")}</strong><p>${t("点击右上角「声音 OFF」，")}<br>${t("让音乐与音效陪你上路。")}</p></aside><div class="eyebrow">${t("A WRONG TURN. A BETTER QUESTION.")}</div><h1>Wanderer<span>Lost Street</span></h1><p class="powered">${t("Powered by DINOv2 SALAD")}</p><button class="language-toggle" id="language-toggle" type="button" aria-label="${getLanguage()==='en'?'Switch to Chinese':'切换到英文'}"><span aria-hidden="true">◎</span> ${getLanguage()==='en'?'中文':'English'}</button><div class="menu-actions"><button class="primary" id="start-game">${t("开始游戏")} <small>${t("START ENGINE")}</small></button><button class="secondary" id="exit-game">${t("退出")} <small>${t("LEAVE THE ROAD")}</small></button></div><div class="film-label">${t("ONE CAR. TOO MANY MEMORIES.")}<br>${t("A LONG WAY HOME.")}</div><div class="menu-foot"><span>${t("TEAM 12")} <em> / </em> ${t("CREATIVE–2")} <em> / </em> ${t("DIRECTOR’S CUT 03")}</span><span>${t("约 7–9 分钟")}<br>${t("LOW-POLY ROAD STORY")}</span></div></section>`;
  $('#language-toggle').onclick=()=>{
    setLanguage(getLanguage()==='en'?'zh':'en');renderMenu();
    ui.querySelector('.menu').style.animation='none';
    $('#language-toggle').focus({preventScroll:true});
  };
  setSoundUI();$('#start-game').disabled=!assetsLoaded;if(!assetsLoaded)$('#start-game').textContent=t("正在载入角色…");
  $('#start-game').onclick=()=>{$('#start-game').disabled=true;if(sound.enabled)sound.enable().then(setSoundUI).catch(()=>{});startStory();};
  $('#exit-game').onclick=()=>{world.paused=true;sound.setScene('ending');stageSet('exit');ui.innerHTML=`<section class="exit-screen"><h2>${t("DRIVE SAFE.")}</h2><p>${t("旅程已暂停。可以关闭此标签页，或再上一次路。")}</p><button class="secondary" id="return-menu">${t("返回主菜单")}</button></section>`;$('#return-menu').onclick=showMenu;};
}

async function takePhoto(index){
  stageSet('photo-'+index);world.photo(index);await sleep(900);
  ui.innerHTML=`<section class="photo-panel"><div class="viewfinder" id="photo-view" tabindex="0" aria-label="${t("取景框：拖动或使用方向键调整镜头")}"><div class="photo-info">${t("MEMORY")} ${String(index+1).padStart(2,'0')} / 03 · ${t(PLACES[index].name)}</div><span class="crosshair">+</span><div class="photo-bottom">${t("YOUR FRAME / YOUR MEMORY")}</div></div><div class="photo-controls"><div class="direction-pad">${[['ArrowLeft',t("左")],['ArrowUp',t("上")],['ArrowDown',t("下")],['ArrowRight',t("右")]].map(([key,label])=>`<button class="small-btn" data-camera-key="${key}" aria-label="${t("镜头向")}${label}">${label}</button>`).join('')}</div><label class="zoom-label">${t("近")} <input id="photo-zoom" aria-label="${t("镜头视野角度")}" type="range" min="38" max="58" step=".1" value="48"> ${t("远")}</label><button class="small-btn" id="reset-photo">${t("重置 / R")}</button><button class="shutter" aria-label="${t("拍下")}${t(PLACES[index].name)}" id="shutter"></button></div><p>${t("拖动取景 · 方向键移动 · 滚轮 / ± 缩放 · 空格拍照")}</p><p class="photo-explainer">${t("你的取景保存到相册；教学使用另存的标准视图，不受本次构图影响。")}</p></section>${album()}`;
  const view=$('#photo-view');world.photoFrame=view.getBoundingClientRect();world.snapCamera=true;let drag=null;
  view.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY};view.setPointerCapture(e.pointerId);view.focus();};
  view.onpointermove=e=>{if(!drag)return;world.adjustPhoto(-(e.clientX-drag.x)*.0018,(e.clientY-drag.y)*.0015);drag={x:e.clientX,y:e.clientY};};
  view.onpointerup=view.onpointercancel=()=>drag=null;
  view.addEventListener('wheel',e=>{e.preventDefault();world.adjustPhoto(0,0,e.deltaY*.02);},{passive:false});
  $('#photo-zoom').oninput=e=>world.adjustPhoto(0,0,Number(e.target.value)-world.photoAim.fov);
  $('#reset-photo').onclick=()=>{world.resetPhoto();sound.click();};
  ui.querySelectorAll('[data-camera-key]').forEach(button=>{button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);world.photoKeys.add(button.dataset.cameraKey);};button.onpointerup=button.onpointercancel=()=>world.photoKeys.delete(button.dataset.cameraKey);button.onclick=()=>world.adjustPhoto(button.dataset.cameraKey==='ArrowLeft'?.025:button.dataset.cameraKey==='ArrowRight'?-.025:0,button.dataset.cameraKey==='ArrowUp'?.02:button.dataset.cameraKey==='ArrowDown'?-.02:0);});
  return new Promise(resolve=>{let snapped=false;const snap=()=>{if(snapped)return;snapped=true;playerPhotos[index]=world.capturePhoto(view.getBoundingClientRect());sound.shutter();$('#flash').classList.remove('go');void $('#flash').offsetWidth;$('#flash').classList.add('go');collected=index+1;toast(`${t("MEMORY SAVED · ")}${t(PLACES[index].name)}`);ui.innerHTML=album();world.stop();choice=null;resolve();};$('#shutter').onclick=snap;choice=snap;});
}

function retrieval(method){
  stageSet(method);dialogue.hidden=true;
  return openRetrieval({method,ui,photos,query:nightPhoto,sound,toast,clock:()=>world.elapsed,reduced,sleep,setActivity,isPaused:()=>paused});
}

function storyGeometry(){
  return world.illustrationGeometry();
}
async function geometryLesson(){
  stageSet('geometry');const generation=runId;let step=0;const [left,right]=await Promise.all([loadImage(nightPhoto),loadImage(photos[1])]);if(generation!==runId)throw new Error('cancelled');const g=storyGeometry();
  let done;const result=new Promise(resolve=>done=resolve);
  const captions=[[t("先找到可辨认的细节。"),t("SuperPoint：在图像中检测关键点并计算局部描述。"),t("建立对应")],[t("哪些细节可能是同一个？"),t("LightGlue：提出两张图之间的局部对应。连线多，并不代表都正确。"),t("运行几何检查")],[t("大多数对应，能否支持同一个几何关系？"),t("RANSAC：估计基础矩阵，区分支持模型的内点与外点。通过检查也不保证地点绝对正确。"),t("查看空间分布")],[t("证据不应该挤在一个角落。"),t("AVGR 的覆盖项检查内点在两张图上的网格分布。广泛支持比只盯着一小块标牌更有解释力。"),t("接受地点并继续")]];
  const render=()=>{
    ui.innerHTML=`<section class="console"><div class="console-head"><div><div class="eyebrow">${t("EVIDENCE BEFORE CONFIDENCE")}</div><h2>${captions[step][0]}</h2><p>${captions[step][1]}</p></div><span class="chip">${t("教学连线 · 非真实推理")}</span></div><canvas id="geometry-canvas" class="match-canvas"></canvas><div class="steps">${[t("01 / 找到细节"),t("02 / 建立对应"),t("03 / 几何验证"),t("04 / 空间覆盖")].map((t,i)=>`<div class="step ${i<=step?'active':''}">${t}</div>`).join('')}</div><div class="console-footer"><p>${step<2?t("点和线用于解释流程；这里的匹配是示意，不由 SuperPoint / LightGlue 实际计算。"):t("示意：53 对匹配 · 42 个内点 · 11 个外点。真实模型证据可在通关后的实验终端查看。")}</p><button id="geometry-next" class="primary">${captions[step][2]}</button></div></section>`;
    drawPairs($('#geometry-canvas'),left,right,g,{lines:step>=1,outliers:step<2,grid:step===3});
    $('#geometry-next').onclick=()=>{sound.click();if(step<3){step++;render();}else{sound.success();ui.innerHTML='';done();}};
  };render();return result;
}

function budgetLesson(){
  stageSet('budget');let checked=0;const leader=.55+.25*.8+.1*.8+.1*.75,gaps=[.16,.21,.28,.32];const decision=adaptiveDecision({leader,unseen:gaps});
  let done;const promise=new Promise(resolve=>done=resolve);
  const render=()=>{
    ui.innerHTML=`<section class="console" style="max-width:800px"><div class="console-head"><div><div class="eyebrow">${t("AVGR / KNOW WHEN TO STOP")}</div><h2>${checked?t("已经足够。现在，回家。"):t("还需要再检查四个候选吗？")}</h2><p>${t("独立算例：假设第一名有 80 个内点、80% 内点率和 75% 覆盖，满足提前停止门槛。")}</p></div><span class="chip">${t("可计算的分数上界")}</span></div><div class="metrics"><div><strong>${checked?'1 / 5':'0 / 5'}</strong>${t("已验证候选")}</div><div><strong>${checked?leader.toFixed(2):'—'}</strong>${t("当前最佳分数")}</div><div><strong>${decision.bound.toFixed(2)}</strong>${t("未验证候选最高可能分数")}</div></div><div class="progress-bound"><span style="width:${checked?91:0}%;transition:width .7s"></span></div><p class="modal-copy">${checked?'0.91 > '+decision.bound.toFixed(2)+t("。即使剩余候选的几何部分满分，也无法超过当前答案。因此可以跳过它们。"):t("按一下，验证排在第一位的候选。AVGR 不需要预先读取其他候选的几何结果。")}</p><div class="map-strip">${[t("TOP 1"),t("TOP 2"),t("TOP 3"),t("TOP 4"),t("TOP 5")].map((s,i)=>`<div class="map-stop ${checked&&i===0?'active':''}">${s}<br>${checked?(i===0?t("已验证"):t("跳过")):t("等待")}</div>`).join('')}</div><div class="console-footer"><p>${t("上界 = 0.55 × exp(−相似度差 / 0.1) + 0.45。")}<br>${t("此处数字为教学设置，不是本次游戏性能测量。")}</p><button id="budget-next" class="primary">${checked?t("沿记忆中的路线回家"):t("验证第一个候选")}</button></div></section>`;
    $('#budget-next').onclick=()=>{sound.click();if(!checked){checked=1;render();}else{ui.innerHTML='';done();}};
  };render();return promise;
}

async function startStory(){
  const id=++runId;const act=async p=>{await p;if(id!==runId)throw new Error('cancelled');};
  $('#pause').hidden=true;collected=0;playerPhotos=[];stageSet('opening');sound.setScene('story');
  try{
    document.body.dataset.intro='fading-out';$('#transition').classList.add('slow','dark');await act(sleep(1400));
    ui.innerHTML='';world.start();world.arrive(0);
    photos=MEMORIES.map((_,i)=>world.snapshot(i,false));nightPhoto=world.snapshot(1,true);
    document.body.dataset.intro='title';$('#intro-title').classList.add('visible');await act(sleep(5200));
    document.body.dataset.intro='revealing';sound.playEffect('ignition');$('#transition').classList.remove('dark');await act(sleep(1500));
    $('#intro-title').classList.remove('visible');await act(sleep(650));$('#transition').classList.remove('slow');document.body.dataset.intro='done';
    stageSet('departure');$('#pause').hidden=false;hud(t("离家出走？只是兜个风。"),t("收集沿途的三个地标。"));await act(say(lines.departure));
    for(let i=0;i<3;i++){
      stageSet(PLACES[i].id);const destination=-PLACES[i].z-8;
      await act(cut(()=>{world.arrive(destination-30);hud(t(PLACES[i].name),`${i+1} / 3 · ${t("让今天留下点记忆。")}`);}));
      await act(world.driveTo(destination));await act(say(lines[PLACES[i].id]));await act(takePhoto(i));await act(sleep(750));
    }
    stageSet('carefree');ui.innerHTML=`<div class="film-caption"><span>${t("NOT A WORRY IN THE WORLD.")}</span><p>${t("在这之后，他又拍了很多照片。")}<br>${t("更多街角，更多水塔。一个也没记住怎么回去。")}</p></div>`;
    await act(world.driveAway());await act(sleep(800));
    stageSet('lost');await act(cut(()=>{sound.stopEffect();world.setNight(true);world.arrive(127);hud(t("同一座城，另一副面孔。"),t("用照片，找回家的路。"));}));sound.setScene('lost');chapter(t("CHAPTER 02 / AFTER HOURS"),t("天黑了，还能认出同一条街吗？"));await act(sleep(4200));await act(say(lines.lost));
    await act(retrieval('netvlad'));await act(cut(()=>{world.arrive(312);hud(t("导航终点：底片 17 的水塔"),t("水塔很像，旁边的小建筑却不一样。"));}));await act(say(lines.wrong));
    stageSet('arrival');sound.setScene('encounter');world.showTachyon(false);ui.innerHTML='';
    document.body.dataset.cue='laugh';await act(Promise.all([sound.playEffect('laugh'),say(lines.laugh,{focus:'RYAN',cutCamera:true,shot:1})]));
    world.revealTachyon();ui.innerHTML=`<div class="portrait-tag">${t("UNEXPECTED ENCOUNTER")}<strong>${t("AGNES TACHYON")}</strong>${t("RESEARCHER / PROBABLY")}</div>`;
    document.body.dataset.cue='first-line-silence';await act(say(lines.encounterFirst,{preserveCamera:true}));
    $('#alert-mark').hidden=false;document.body.dataset.cue='alert';sound.playEffect('alert',{loop:true});
    await act(say(lines.reaction,{onFirstClick:hideAlert,cutCamera:true,shot:1}));hideAlert();await act(say(lines.arrival));
    stageSet('teaching');await act(cut(()=>{ui.innerHTML='';world.beginLesson(0);}));await act(openTeaching({world,ui,setActivity,sound}));
    stageSet('retry');world.directDialogue('TACHYON',{force:true,index:0});await act(sleep(650));await act(say(lines.retry,{preserveCamera:true}));
    await act(retrieval('salad'));world.showTachyon();await act(say(lines.verify));await act(geometryLesson());
    world.showTachyon();stageSet('avgr');await act(say(lines.avgr));await act(budgetLesson());
    // Only fade for the return-route location change; drive through the remaining landmarks.
    stageSet('home');let returnDrive;
    await act(cut(()=>{world.tachyon.visible=false;world.arrive(130);hud(t("RETURN ROUTE / 归途"),t("水塔 → 甜甜圈店 → 家 · 沿预设路线行驶"));returnDrive=world.driveTo(64);}));
    await act(returnDrive);world.frameDiner();hud(t("MOON DONUTS / 熟悉的街角"),t("认出熟悉的甜甜圈店。"));await act(sleep(3600));
    await act(world.driveTo(4));hud(t("HOME / 终于到家"),t("还是那扇熟悉的门。"));world.showTachyon();
    world.frameFarewell('agnes');await act(say([lines.home[0]],{preserveCamera:true}));
    world.frameFarewell('ryan');await act(say([lines.home[1]],{preserveCamera:true}));
    world.frameFarewell('empty');ui.innerHTML='';stageSet('vanish');await act(sleep(1100));await act(say(lines.vanish,{preserveCamera:true}));showEnding();
  }catch(e){if(e.message!=='cancelled'){console.error(e);toast(t("场景加载出现问题，可按 ESC 返回主菜单重试。"));}}
}

function showEnding(){
  stageSet('ending');world.stop();sound.setScene('ending');dialogue.hidden=true;
  ui.innerHTML=`<section class="ending"><div class="eyebrow">${t("A SMALL EXPERIMENT IN FINDING YOUR WAY")}</div><h1>${t("HOME, AT LAST.")}</h1><p>${t("先找候选，再查证据，最后决定是否相信。")}<br>${t("看起来像，不代表就是同一个地方。")}</p><div class="end-summary"><div><strong>03 +</strong><span>${t("一整天的记忆")}</span></div><div><strong>01</strong><span>${t("错误的转弯")}</span></div><div><strong>??</strong><span>${t("神秘女士的位置")}</span></div></div><div class="ending-actions"><button class="primary" id="open-website">${t("体验完整实验网站")}</button><button class="secondary" id="open-lab">${t("查看真实实验")}</button><button class="secondary" id="replay">${t("再开一次")}</button><button class="secondary" id="credits">${t("素材与制作说明")}</button></div><p class="footnote">${t("本片为地点识别教学模拟。剧情候选与匹配线不是实时模型输出。")}<br>${t("真实实验照片、结果和几何证据在「实验终端」中独立展示。")}</p></section>`;
  $('#open-website').onclick=showWebsiteGuide;$('#open-lab').onclick=showLab;$('#replay').onclick=showMenu;$('#credits').onclick=showAssets;
}

function showWebsiteGuide(){
  pauseWorld();modalBody.innerHTML=websiteGuide();modal.showModal();modalBody.querySelector('.modal-close').onclick=resumeWorld;
}

function pauseWorld(){paused=true;world.paused=true;world.clearPhotoInput();sound.setPaused(true);}
function resumeWorld(){paused=false;world.paused=false;sound.setPaused(false);if(modal.open)modal.close();}
function showLab(){pauseWorld();openLab(modal,modalBody,resumeWorld);}
function showPause(){
  if(['menu','exit','opening'].includes(stage))return;pauseWorld();modalBody.innerHTML=`<div class="modal-head"><div><div class="eyebrow">${t("ENGINE IDLING")}</div><h2>${t("休息一下，再上路。")}</h2></div><button class="modal-close">${t("继续")}</button></div><p class="modal-copy">${t("点击或空格：补全 / 推进对白。拍照时也可按空格。ESC：暂停。")}<br>${t("已自动载入 Ryan Car、Agnes Tachyon 与你提供的音乐音效。拍照时拖动或使用方向键调整镜头，滚轮 / ± 缩放，R 重置。")}</p><div class="ending-actions" style="justify-content:flex-start"><button class="primary" id="resume">${t("继续旅程")}</button><button class="secondary" id="pause-lab">${t("真实实验")}</button><button class="secondary" id="pause-assets">${t("模型 / 音乐")}</button><button class="secondary" id="restart">${t("返回主菜单")}</button></div>`;
  modal.showModal();modalBody.querySelector('.modal-close').onclick=resumeWorld;$('#resume').onclick=resumeWorld;$('#restart').onclick=()=>{resumeWorld();showMenu();};$('#pause-lab').onclick=()=>{modal.close();showLab();};$('#pause-assets').onclick=()=>{modal.close();showAssets();};
}
function showAssets(){
  pauseWorld();modalBody.innerHTML=`<div class="modal-head"><h2>${t("演员、声音与实验边界")}</h2><button class="modal-close">${t("关闭")}</button></div><p class="modal-copy">${t("已载入 sucai 中的 Ryan Car 与 Agnes Tachyon 原模型。速子的手臂使用骨骼姿势，胸部与头部有轻微呼吸动作。下面可临时替换素材；手动导入的文件仅用于本次浏览器会话，不会上传。")}</p><div class="asset-grid"><label>Ryan Car<small>${t("替换车模 · 自包含 .glb")}</small><input type="file" accept=".glb" data-asset="car"></label><label>Agnes Tachyon<small>${t("替换角色 · 已支持原版速子骨骼托腮姿势")}</small><input type="file" accept=".glb" data-asset="tachyon"></label><label>${t("菜单音乐")}<small>${t("当前：Nightcall（用户提供的去前奏版本）")}</small><input type="file" accept="audio/*" data-asset="music"></label></div><p id="asset-status" class="modal-copy" role="status">${t("当前音景：Nightcall / Lost Theme / Metal Gear Alert / 速子笑声 / 真实引擎。文件来自用户提供的 sucai，仅本地开发使用。")}</p><div class="credits">${t("故事与交互：Team 12 / Creative-2 · 渲染：Three.js (MIT)")}<br>${t("指定模型来源：")}<a href="https://sketchfab.com/3d-models/ryan-car-ea14e32e28664b5896817136b83de2ca" target="_blank" rel="noreferrer">Ryan Car / valvetin</a>${t("（源页面标注 CC Attribution）")} · <a href="https://sketchfab.com/3d-models/agnes-tachyon-chibi-091bbe252eed4a97bb00fe7871ce6451" target="_blank" rel="noreferrer">Agnes Tachyon Chibi</a>${t("（用户提供 GLB）")}<br>${t("游戏夜景与几何连线为教学模拟；真实数据集并非这个 low-poly 世界。游戏沿预设路线回家，不执行 SLAM 或度量位姿估计。真实结果见独立实验终端。")}</div>`;
  modal.showModal();modalBody.querySelector('.modal-close').onclick=resumeWorld;
  modalBody.querySelectorAll('[data-asset]').forEach(input=>input.onchange=async()=>{
    const file=input.files[0];if(!file)return;const status=$('#asset-status');status.textContent=t("正在载入…");input.disabled=true;
    try{if(file.size>100*1024*1024)throw new Error(t("基础版建议使用小于 100 MB 的文件"));if(input.dataset.asset==='music'){sound.importMusic(file);status.textContent=`${t("已载入音乐：")}${file.name}${t("。返回主菜单后播放。")}`;}else{await world.importModel(input.dataset.asset,file);status.textContent=`${t("已载入 ")}${file.name}${t("。关闭面板查看；刷新页面恢复 sucai 默认模型。")}`;}}
    catch(e){status.textContent=t("导入失败：")+e.message;}finally{input.disabled=false;}
  });
}
$('#pause').onclick=showPause;
modal.addEventListener('cancel',e=>{e.preventDefault();resumeWorld();});
document.addEventListener('keydown',e=>{
  if(e.code==='Escape'){if(modal.open)return;showPause();return;}
  if(modal.open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if(world.mode==='photo'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Equal','Minus','KeyR'].includes(e.code)){e.preventDefault();if(e.code==='KeyR')world.resetPhoto();else world.photoKeys.add(e.code);return;}
  if(e.repeat)return;
  if(e.code==='KeyM'){toggleSound();return;}
  if(e.code==='Space'||e.code==='Enter'){
    if(!dialogue.hidden){e.preventDefault();advance();}
    else if(choice){e.preventDefault();choice();}
  }
});
document.addEventListener('keyup',e=>world.photoKeys.delete(e.code));
window.addEventListener('blur',()=>world.clearPhotoInput());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stage!=='menu'&&stage!=='exit'&&!modal.open)showPause();});
setSoundUI();showMenu();
world.loadAssets().then(errors=>{assetsLoaded=true;document.body.dataset.assets=errors.length?'partial':'loaded';if(stage==='menu'){const button=$('#start-game');button.disabled=false;button.innerHTML=`${t("开始游戏")} <small>${t("START ENGINE")}</small>`;}if(errors.length)toast(t("部分角色加载失败，暂用替身：")+errors.join('；'));});
$('#transition').classList.add('dark');
requestAnimationFrame(()=>requestAnimationFrame(()=>$('#transition').classList.remove('dark')));
