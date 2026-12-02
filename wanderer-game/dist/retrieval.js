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
      const navigation=ui.querySelector('#trust-vlad'),self=ui.querySelector('#trust-self');
      if(source==='self'){
        // Move the original buttons, keeping their labels and identities intact.
        ui.querySelector('[data-navigation-slot]').append(self);
        ui.querySelector('[data-personal-slot]').append(navigation);
        ui.querySelector('[data-navigation-label]').textContent='你的原选择 · 未执行';
        ui.querySelector('[data-personal-label]').textContent='导航强制接管 · 已执行';
      }
      navigation.classList.add('decision-executed');
      ui.querySelector('[data-decision-hint]').textContent=source==='self'?'选择权已被偷走。非常「智能」的导航。':'收到。让导航带路。';
      ui.querySelector('[data-decision-note]').textContent='剧情恶作剧 · 本段固定驶向错误地点，不代表模型实测。';
      ui.querySelector('#selection-note').innerHTML=source==='self'?'<strong>你点了「相信自己」 → 导航却替你选了 NetVLAD！</strong><span>按钮被调包：最终执行底片 17，驶向错误的水塔。</span>':'<strong>已相信 NetVLAD → 执行底片 17</strong><span>导航要带我们去它选中的水塔了……</span>';
      try{await sleep(2300);}catch{return;}
    }
    ui.innerHTML='';done({source,selected});
  };
  const render=()=>{
    cleanup();
    const deciding=revealed&&method==='netvlad';
    ui.innerHTML=`<section class="console memory-console" data-decision="selecting">
      <div class="console-head"><div><div class="eyebrow">${method==='netvlad'?'NETVLAD / CLASSIC EDITION':'DINOv2-SALAD / CONTEXT MATTERS'}</div><h2>${deciding?'相信导航，还是相信自己？':method==='netvlad'?'你觉得，我们在哪？':'先看水塔，再看它的邻居。'}</h2><p>${deciding?'照片已经选好。现在决定：让谁来带路？':method==='netvlad'?'先凭直觉选择一张白天照片，再查看导航的判断。':'角度不同也可能是同一地点；外形相似也可能来自另一条街。'}</p></div><span class="chip">教学模拟 · 非模型实测</span></div>
      <div class="retrieval-grid"><div class="retrieval-query"><div class="mini-title">WHAT WE SEE / 现在</div><img class="query-photo" src="${query}" alt="夜间水塔与旁边的红砖修理铺"><p class="photo-caption">夜间视角 · 六张候选来自一整天的相册</p></div><div class="candidates">${order.map((p,i)=>`<button class="candidate ${selected===p?'selected':''}" data-place="${p}" aria-label="${MEMORY_LABELS[p]}"><img src="${photos[p]}" alt="${MEMORY_LABELS[p]}"><span class="rank">${revealed?'RANK '+(i+1):'MEMORY'}</span><strong>${MEMORY_LABELS[p]}</strong><div class="score">${revealed?'示意分数 <span'+(i===0?' class="model-top-score"':'')+'>'+scores[method][i].toFixed(2)+'</span>'+(i===0?' <span class="model-top-label">模型首选</span>':''):MEMORY_HINTS[p]}</div></button>`).join('')}</div></div>
      <div class="console-footer ${deciding?'decision-footer':''}"><p id="selection-note" role="status">${deciding?'<strong>FINAL DECISION / 谁来带路？</strong><span>NetVLAD 选择底片 17；你选择了'+MEMORY_LABELS[selected]+'。</span>':selected===null?'看看水塔旁的小建筑：它们在同一个位置吗？':'已选择：'+MEMORY_LABELS[selected]}</p>
      ${deciding?`<div class="decision-arena" id="decision-arena"><span data-decision-hint>当然，你也有自己的判断。</span><div class="decision-options"><div class="decision-option"><span data-navigation-label>导航的选择 · 底片 17</span><div class="decision-slot" data-navigation-slot><button class="primary" id="trust-vlad">相信 NetVLAD 的判断</button></div></div><div class="decision-option"><span data-personal-label>你的选择 · ${MEMORY_LABELS[selected]}</span><div class="decision-slot" data-personal-slot><button class="secondary" id="trust-self">相信自己的判断</button></div></div></div><small data-decision-note>这一次，你想让谁带路？</small></div>`:`<button class="primary" id="confirm-choice" ${selected===null?'disabled':''}>${method==='netvlad'?'查看导航判断':'检查这个地点'}</button>`}</div></section>`;
    if(firstRender&&method==='salad')ui.querySelector('.console').classList.add('question-enter');firstRender=false;
    ui.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{if(committed||(revealed&&method==='netvlad'&&controller))return;selected=Number(b.dataset.place);sound.click();render();});
    if(revealed&&method==='netvlad'){
      const panel=ui.querySelector('.console');panel.dataset.decision='deciding';
      ui.querySelector('#trust-vlad').onclick=()=>commit('navigation');
      if(selected===1){controller=mountDecision(ui.querySelector('#decision-arena'),ui.querySelector('#trust-self'),{clock,reduced,isPaused,commit:()=>commit('self')});setActivity(controller);}
      else ui.querySelector('#trust-self').onclick=()=>commit('self');
    }else ui.querySelector('#confirm-choice').onclick=()=>{
      if(method==='netvlad'){revealed=true;sound.click();render();return;}
      if(selected!==1){toast('别只认水塔：对比红砖修理铺、烟囱和黄色售货亭。');return;}
      sound.success();commit('verified');
    };
  };
  render();return result;
}
