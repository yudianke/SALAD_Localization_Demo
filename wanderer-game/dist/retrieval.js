import {mountDecision} from './decision.js';

export const candidateOrder=method=>method==='netvlad'?[3,1,2,0,4,5]:[1,3,0,5,2,4];
export const MEMORY_LABELS=['底片 01 · 街边小店','底片 02 · 水塔','底片 03 · 加油站','底片 17 · 水塔','底片 23 · 游戏厅','底片 31 · 广告街角'];
export const MEMORY_HINTS=['午前 / 主街','午前 / 另一拍摄角度','午前 / 最后一站','午后 / 水塔街区','午后 / 旧商业街','傍晚 / 路口'];
const scores={netvlad:[.78,.71,.52,.48,.44,.39],salad:[.89,.75,.58,.49,.44,.37]};

export function openRetrieval({method,ui,photos,query,sound,toast,clock,reduced,sleep,setActivity,isPaused=()=>false}){
  let selected=null,revealed=method==='salad',committed=false,controller=null,done,firstRender=true;
  const order=candidateOrder(method),result=new Promise(resolve=>done=resolve);
  const cleanup=()=>{controller?.dispose();controller=null;setActivity(null);};
  const commit=async source=>{
    if(committed)return;committed=true;cleanup();sound.click();
    if(method==='netvlad'){
      selected=3;ui.querySelectorAll('[data-place]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.place)===3));
      ui.querySelector('.console').dataset.decision=source==='self'?'overridden':'trusted';
      ui.querySelectorAll('button').forEach(b=>b.disabled=true);
      const self=ui.querySelector('#trust-self');if(self){self.style.left='12px';self.style.top='36px';self.textContent='相信 NetVLAD 的判断';self.classList.add('overridden');}
      ui.querySelector('#selection-note').textContent=source==='self'?'输入已收到：相信 NetVLAD。导航接管了你的“自主决定”。':'导航已选择底片 17。出发。';
      try{await sleep(1300);}catch{return;}
    }
    ui.innerHTML='';done({source,selected});
  };
  const render=()=>{
    cleanup();
    ui.innerHTML=`<section class="console memory-console" data-decision="selecting"><div class="console-head"><div><div class="eyebrow">${method==='netvlad'?'NETVLAD / CLASSIC EDITION':'DINOv2-SALAD / CONTEXT MATTERS'}</div><h2>${method==='netvlad'?'你觉得，我们在哪？':'先看水塔，再看它的邻居。'}</h2><p>${method==='netvlad'?'先凭直觉选择一张白天照片，再查看导航的判断。':'角度不同也可能是同一地点；外形相似也可能来自另一条街。'}</p></div><span class="chip">教学模拟 · 非模型实测</span></div><div class="retrieval-grid"><div class="retrieval-query"><div class="mini-title">WHAT WE SEE / 现在</div><img class="query-photo" src="${query}" alt="夜间水塔与旁边的红砖修理铺"><p class="photo-caption">夜间视角 · 六张候选来自一整天的相册</p></div><div class="candidates">${order.map((p,i)=>`<button class="candidate ${selected===p?'selected':''}" data-place="${p}" aria-label="${MEMORY_LABELS[p]}"><img src="${photos[p]}" alt="${MEMORY_LABELS[p]}"><span class="rank">${revealed?'RANK '+(i+1):'MEMORY'}</span><strong>${MEMORY_LABELS[p]}</strong><div class="score">${revealed?'示意分数 <span'+(i===0?' class="model-top-score"':'')+'>'+scores[method][i].toFixed(2)+'</span>'+(i===0?' <span class="model-top-label">模型首选</span>':''):MEMORY_HINTS[p]}</div></button>`).join('')}</div></div><div class="console-footer"><p id="selection-note">${revealed&&method==='netvlad'?'NetVLAD 把底片 17 排在首位。你要相信导航，还是自己？':selected===null?'看看水塔旁的小建筑：它们在同一个位置吗？':'已选择：'+MEMORY_LABELS[selected]}</p>${revealed&&method==='netvlad'?'<button class="primary" id="trust-vlad">相信 NetVLAD 的判断</button>':`<button class="primary" id="confirm-choice" ${selected===null?'disabled':''}>${method==='netvlad'?'查看导航判断':'检查这个地点'}</button>`}</div>${revealed&&method==='netvlad'&&selected===1?`<div class="decision-arena" id="decision-arena"><span data-decision-hint>FINAL DECISION · 当然，你也有自己的判断。</span><button class="secondary" id="trust-self">相信自己的判断</button><button class="small-btn decision-recall" data-decision-recall hidden>让按钮回到原位</button><small data-decision-note></small></div>`:''}</section>`;
    if(firstRender&&method==='salad')ui.querySelector('.console').classList.add('question-enter');firstRender=false;
    ui.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{if(committed||(revealed&&method==='netvlad'&&controller))return;selected=Number(b.dataset.place);sound.click();render();});
    if(revealed&&method==='netvlad'){
      const panel=ui.querySelector('.console'),footer=ui.querySelector('.console-footer'),arena=ui.querySelector('#decision-arena');
      panel.dataset.decision='deciding';if(arena){footer.classList.add('decision-footer');footer.append(arena);}
      ui.querySelector('#trust-vlad').onclick=()=>commit('navigation');
      if(selected===1){controller=mountDecision(ui.querySelector('#decision-arena'),ui.querySelector('#trust-self'),{clock,reduced,isPaused,commit:()=>commit('self')});setActivity(controller);}
      else ui.querySelector('#selection-note').textContent='NetVLAD 把底片 17 排在首位。可以相信导航，也可以直接点击其他照片改选。';
    }else ui.querySelector('#confirm-choice').onclick=()=>{
      if(method==='netvlad'){revealed=true;sound.click();render();return;}
      if(selected!==1){toast('别只认水塔：对比红砖修理铺、烟囱和黄色售货亭。');return;}
      sound.success();commit('verified');
    };
  };
  render();return result;
}
