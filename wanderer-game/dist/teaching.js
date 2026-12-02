import {LESSONS} from './lesson-scenes.js';

export function openTeaching({world,ui,setActivity,sound}){
  let index=0,done,showEvidence=true;
  const result=new Promise(resolve=>done=resolve);
  const render=()=>{
    world.beginLesson(index);const lesson=LESSONS[index],reference=world.lessonSnapshot();
    ui.innerHTML=`<section class="lesson-screen" data-lesson="${lesson.id}"><div class="lesson-heading"><div class="eyebrow">AGNES / FIELD NOTES · ${index+1} / 4</div><h2>${lesson.title}</h2><span class="chip">动态教学示意 · 未运行模型</span></div><svg id="lesson-evidence" aria-hidden="true"></svg><aside class="lesson-reference"><span>REFERENCE / 变化之前</span><img src="${reference}" alt="${lesson.title}：变化前的参考视图"><p>主画面：场景实时变化</p></aside><div class="lesson-caption"><strong>AGNES TACHYON</strong><h3>${lesson.en}</h3><p id="lesson-phase" aria-live="polite"></p><p>${lesson.line}</p><div class="lesson-progress"><span id="lesson-progress"></span></div><div class="lesson-controls"><button class="small-btn" id="lesson-prev" ${index===0?'disabled':''}>上一幕</button><button class="small-btn" id="lesson-replay">重播这一幕</button><label><input id="lesson-overlay" type="checkbox" ${showEvidence?'checked':''}> 场景线索</label><button class="primary" id="lesson-next" disabled>${lesson.button}</button></div><small>演示解释挑战与潜在优势；不代表 SALAD 或 NetVLAD 在这些场景中的实测结果。</small></div></section>`;
    ui.querySelector('#lesson-replay').onclick=()=>{sound.click();render();};
    ui.querySelector('#lesson-prev').onclick=()=>{if(index>0){index--;render();}};
    ui.querySelector('#lesson-overlay').onchange=e=>showEvidence=e.target.checked;
    ui.querySelector('#lesson-next').onclick=()=>{sound.click();if(index<3){index++;render();}else{setActivity(null);world.endLessons();ui.innerHTML='';done();}};
    setActivity({dispose(){},update(){
      const p=world.lessons.progress;ui.querySelector('#lesson-progress').style.width=p*100+'%';ui.querySelector('#lesson-next').disabled=p<.85;
      const phase=world.lessons.phase;ui.querySelector('.lesson-screen').dataset.phase=phase;ui.querySelector('#lesson-phase').textContent=lesson.phases[phase];
      const svg=ui.querySelector('#lesson-evidence');svg.setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);
      svg.innerHTML=showEvidence?world.lessons.evidence().filter(p=>p.visible&&p.x>30&&p.x<innerWidth-30&&p.y>95&&p.y<innerHeight*.68).map(p=>`<g><circle cx="${p.x}" cy="${p.y}" r="12"/><text x="${p.x+(p.x>innerWidth-100?-18:18)}" text-anchor="${p.x>innerWidth-100?'end':'start'}" y="${p.y+5}">${p.label}</text></g>`).join(''):'';
    }});
  };render();return result;
}
