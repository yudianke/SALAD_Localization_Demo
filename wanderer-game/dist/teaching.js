import {t,getLanguage} from './i18n.js';
import {LESSONS} from './lesson-scenes.js';
import {lessonVoices,LessonNarration} from './voice.js';

export function openTeaching({world,ui,setActivity,sound}){
  let index=0,done,showEvidence=true;
  const result=new Promise(resolve=>done=resolve);
  const render=()=>{
    setActivity(null);world.beginLesson(index);const lesson=LESSONS[index],reference=world.lessonSnapshot();
    const clips=lessonVoices(lesson.id,getLanguage());
    const narration=clips?new LessonNarration({clips,voice:sound.voice,clock:()=>world.elapsed}):null;
    let narrated=narration?.update();
    if(narration)world.lessons.progressSource=()=>narrated.animation;
    ui.innerHTML=`<section class="lesson-screen" data-lesson="${lesson.id}"><div class="lesson-heading"><div class="eyebrow">${t("AGNES / FIELD NOTES · ")}${index+1} / 4</div><h2>${t("NetVLAD 面临挑战的场景")}</h2><h3 class="lesson-scene-title">${t(lesson.title)}</h3><span class="chip">${t("动态教学示意 · 未运行模型")}</span></div><svg id="lesson-evidence" aria-hidden="true"></svg><aside class="lesson-reference"><span>${t("REFERENCE / 变化之前")}</span><img src="${reference}" alt="${t(lesson.title)}${t("：变化前的参考视图")}"><p>${t("主画面：场景实时变化")}</p></aside><div class="lesson-caption"><strong>${t("AGNES TACHYON")}</strong><h3>${t(lesson.en)}</h3><p id="lesson-phase" aria-live="polite"></p><p>${t(lesson.line)}</p><div class="lesson-progress"><span id="lesson-progress"></span></div><div class="lesson-controls"><button class="small-btn" id="lesson-prev" ${index===0?'disabled':''}>${t("上一幕")}</button><button class="small-btn" id="lesson-replay">${t("重播这一幕")}</button><label><input id="lesson-overlay" type="checkbox" ${showEvidence?'checked':''}> ${t("场景线索")}</label><button class="primary" id="lesson-next" disabled>${t(lesson.button)}</button></div><small>${t("演示解释挑战与潜在优势；不代表 SALAD 或 NetVLAD 在这些场景中的实测结果。")}</small></div></section>`;
    ui.querySelector('#lesson-replay').onclick=()=>{sound.click();render();};
    ui.querySelector('#lesson-prev').onclick=()=>{if(index>0){index--;render();}};
    ui.querySelector('#lesson-overlay').onchange=e=>showEvidence=e.target.checked;
    ui.querySelector('#lesson-next').onclick=()=>{sound.click();if(index<3){index++;render();}else{setActivity(null);world.endLessons();ui.innerHTML='';done();}};
    setActivity({dispose(){narration?.dispose();world.lessons.progressSource=null;},update(){
      narrated=narration?.update();const p=world.lessons.progress;
      ui.querySelector('#lesson-progress').style.width=(narrated?.progress??p)*100+'%';
      ui.querySelector('#lesson-next').disabled=narrated?narrated.step<3:p<.85;
      const phase=narrated?.phase??world.lessons.phase;ui.querySelector('.lesson-screen').dataset.phase=phase;
      ui.querySelector('.lesson-screen').dataset.narration=narrated?String(narrated.step):'none';
      ui.querySelector('#lesson-phase').textContent=t(lesson.phases[phase]);
      const svg=ui.querySelector('#lesson-evidence');svg.setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);
      svg.innerHTML=showEvidence?world.lessons.evidence().filter(p=>p.visible&&p.x>30&&p.x<innerWidth-30&&p.y>95&&p.y<innerHeight*.68).map(p=>`<g><circle cx="${p.x}" cy="${p.y}" r="12"/><text x="${p.x+(p.x>innerWidth-100?-18:18)}" text-anchor="${p.x>innerWidth-100?'end':'start'}" y="${p.y+5}">${t(p.label)}</text></g>`).join(''):'';
    }});
  };render();return result;
}
