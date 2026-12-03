import {t} from './i18n.js';
export const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error(t("图片加载失败")));img.src=url;});}
export function coverage(points,mask,size,grid=4){const cells=new Set();points.forEach(([x,y],i)=>{if(mask[i])cells.add(`${Math.min(grid-1,Math.max(0,Math.floor(x*grid/size[0])))},${Math.min(grid-1,Math.max(0,Math.floor(y*grid/size[1])))}`);});return cells.size/(grid*grid);}
export function drawPairs(canvas,left,right,g,{lines=true,outliers=true,grid=false,points=true}={}){
  const ctx=canvas.getContext('2d');const w=640,h=400,gap=24;canvas.width=w*2+gap;canvas.height=h;
  ctx.fillStyle='#111a29';ctx.fillRect(0,0,canvas.width,h);ctx.drawImage(left,0,0,w,h);ctx.drawImage(right,w+gap,0,w,h);
  const scale=(p,size,offset)=>[(p[0]+.5)*w/size[0]-.5+offset,(p[1]+.5)*h/size[1]-.5];
  if(grid){
    for(const [coords,size,offset] of [[g.query_xy,g.query_size_wh,0],[g.database_xy,g.database_size_wh,w+gap]]){
      const occupied=new Set();coords.forEach((p,i)=>{if(g.inlier_mask[i])occupied.add(`${Math.min(3,Math.max(0,Math.floor(p[0]*4/size[0])))},${Math.min(3,Math.max(0,Math.floor(p[1]*4/size[1])))}`);});
      for(let x=0;x<4;x++)for(let y=0;y<4;y++){if(occupied.has(`${x},${y}`)){ctx.fillStyle='#7cedaa28';ctx.fillRect(offset+x*w/4,y*h/4,w/4,h/4);}ctx.strokeStyle='#e9edcc88';ctx.lineWidth=1;ctx.strokeRect(offset+x*w/4,y*h/4,w/4,h/4);}
    }
  }
  // Downsample only the visualization, never the reported full-evidence metrics.
  const stride=Math.max(1,Math.ceil(g.query_xy.length/160));
  for(let pass=0;pass<2;pass++)for(let i=0;i<g.query_xy.length;i+=stride){const good=g.inlier_mask[i];if(Boolean(good)!==Boolean(pass)||(!good&&!outliers))continue;
    const a=scale(g.query_xy[i],g.query_size_wh,0),b=scale(g.database_xy[i],g.database_size_wh,w+gap);ctx.strokeStyle=good?'#b7efac99':'#ef7b8d66';ctx.fillStyle=good?'#e7f7b9':'#f5a3ad';ctx.lineWidth=1;
    if(lines){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();}
    if(points)for(const p of [a,b]){ctx.beginPath();ctx.arc(...p,2.5,0,Math.PI*2);ctx.fill();}
  }
}

export async function openLab(modal,body,onClose){
  modal.showModal();body.innerHTML=`<div class="modal-head"><h2>${t("实验终端 / FIELD NOTES")}</h2><button class="modal-close">${t("关闭")}</button></div><p class="modal-copy">${t("读取仓库中的真实实验记录…")}</p>`;
  body.querySelector('.modal-close').onclick=onClose;
  try{
    const response=await fetch('./assets/evidence/cases.json');if(!response.ok)throw new Error(t("找不到实验数据"));const data=await response.json();if(!modal.open)return;
    let caseIndex=0,method='salad',rank=0;let drawVersion=0;
    body.innerHTML=`<div class="modal-head"><div><div class="eyebrow">${t("RECORDED EXPERIMENT · 真实实验回放")}</div><h2 style="margin-top:8px">${t("不只是一个公路故事。")}</h2></div><button class="modal-close">${t("关闭")}</button></div>
      <p class="modal-copy">${t("以下来自仓库中 UQ St Lucia 的真实照片、模型输出与几何证据，不是游戏场景推理。原实验含 400 张参考图、120 张查询图；测试集 80 张。GPS 距离 ≤25 m 为评估标签。")}</p>
      <div class="lab-top" id="case-tabs">${data.cases.map((c,i)=>`<button class="small-btn ${i===0?'active':''}" data-case="${i}">${t("Frame ")}${c.id}</button>`).join('')}</div>
      <div class="lab-top"><button class="small-btn active" data-method="salad">DINOv2-SALAD</button><button class="small-btn" data-method="netvlad">NetVLAD</button><span class="chip">${t("保存的 Top-3 · 点击候选检查几何")}</span></div>
      <div id="lab-case"></div><div class="checks"><label><input id="lab-lines" type="checkbox" checked> ${t("匹配连线")}</label><label><input id="lab-outliers" type="checkbox" checked> ${t("显示外点")}</label><label><input id="lab-grid" type="checkbox"> ${t("4×4 空间覆盖")}</label></div>
      <canvas class="match-canvas" id="lab-canvas"></canvas><div id="lab-geometry" class="metrics"></div>
      <h3 style="margin-top:30px;font-weight:500">${t("冻结测试集 · 保存的实测基准")}</h3><div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>${t("系统")}</th><th>${t("准确率")}</th><th>${t("接受精确率")}</th><th>${t("错误接受")}</th><th>${t("平均耗时")}</th></tr></thead><tbody>${Object.entries(data.metrics).map(([k,v])=>`<tr><td>${k.replace('netvlad','NetVLAD').replace('salad','SALAD').replace('_retrieval','').replace('_gv',' + GV').replace('_avgr',' + AVGR')}</td><td>${(v.accuracy*100).toFixed(2)}%</td><td>${(v.accepted_match_precision*100).toFixed(2)}%</td><td>${v.false_accepts}/80</td><td>${v.mean_runtime_ms.toFixed(1)} ms</td></tr>`).join('')}</tbody></table></div>
      <p class="modal-copy">${t("准确率 = 正确 / 全部查询；接受精确率 = 正确 / 被接受查询。时间来自原实验机器，排除模型初始化与可视化，不是当前浏览器性能。GV 基线验证完整 Top-5。SALAD + AVGR 相比 GV 多找回 2 个正确结果，错误接受仍为 2 个。")}</p>
      <div class="credits">${t("剧情中的 low-poly 图像、分数与匹配线为教学模拟；本页为记录回放，没有运行 GPU 模型。只识别参考地点，不估计车辆的度量位姿。")}<br>${t("数据：")}<a href="https://huggingface.co/datasets/medwa126/UQStLuciaMultipleToD" target="_blank" rel="noreferrer">UQ St Lucia</a> · <a href="https://github.com/serizba/salad" target="_blank" rel="noreferrer">DINOv2-SALAD</a> · <a href="https://github.com/cvg/LightGlue" target="_blank" rel="noreferrer">LightGlue</a></div>`;
    body.querySelector('.modal-close').onclick=onClose;
    const renderGeometry=async()=>{const version=++drawVersion;const c=data.cases[caseIndex],selected=c.methods[method][rank],g=selected.geometry;
      const [a,b]=await Promise.all([loadImage(c.image),loadImage(selected.image)]);if(version!==drawVersion||!modal.open||!body.querySelector('#lab-canvas'))return;
      drawPairs(body.querySelector('#lab-canvas'),a,b,g,{lines:body.querySelector('#lab-lines').checked,outliers:body.querySelector('#lab-outliers').checked,grid:body.querySelector('#lab-grid').checked});
      const cov=Math.min(coverage(g.query_xy,g.inlier_mask,g.query_size_wh),coverage(g.database_xy,g.inlier_mask,g.database_size_wh));
      body.querySelector('#lab-geometry').innerHTML=`<div><strong>${g.total_matches}</strong>${t("局部匹配")}</div><div><strong>${g.inlier_count}</strong>${t("RANSAC 内点")}</div><div><strong>${(g.inlier_ratio*100).toFixed(1)}%</strong>${t("内点比例")}</div><div><strong>${(cov*100).toFixed(1)}%</strong>${t("最小网格覆盖")}</div><div><strong>${g.geometry_accepted?t("接受"):t("拒绝")}</strong>${escapeHTML(t(g.geometry_reason))}</div>`;
    };
    const renderCase=()=>{
      const c=data.cases[caseIndex];body.querySelector('#lab-case').innerHTML=`<div class="retrieval-grid"><div class="retrieval-query"><img class="query-photo" src="${c.image}" alt="${t("真实查询帧 ")}${c.id}"><div class="photo-caption">${t("QUERY · ")}${c.id}</div></div><div class="candidates">${c.methods[method].map((v,i)=>`<button class="candidate ${i===rank?'selected':''}" data-rank="${i}"><img src="${v.image}" alt="${t("参考帧 ")}${v.id}"><span class="rank">${t("TOP ")}${v.rank}</span><strong>${t("Frame ")}${v.id}</strong><div class="score">${t("Cosine ")}${v.similarity.toFixed(4)}</div><div class="score">${t("GPS 标签：")}${v.gpsMatch?t("匹配"):t("不匹配")}</div></button>`).join('')}</div></div>`;
      body.querySelectorAll('[data-rank]').forEach(b=>b.onclick=()=>{rank=Number(b.dataset.rank);renderCase();});renderGeometry().catch(e=>{body.querySelector('#lab-geometry').textContent=e.message;});
    };
    body.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>{caseIndex=Number(b.dataset.case);rank=0;body.querySelectorAll('[data-case]').forEach(x=>x.classList.toggle('active',x===b));renderCase();});
    body.querySelectorAll('[data-method]').forEach(b=>b.onclick=()=>{method=b.dataset.method;rank=0;body.querySelectorAll('[data-method]').forEach(x=>x.classList.toggle('active',x===b));renderCase();});
    body.querySelectorAll('.checks input').forEach(b=>b.onchange=()=>renderGeometry().catch(()=>{}));renderCase();
  }catch(e){body.innerHTML=`<div class="modal-head"><h2>${t("实验数据暂不可用")}</h2><button class="modal-close">${t("关闭")}</button></div><p class="modal-copy">${escapeHTML(e.message)}${t("。在项目目录运行 python scripts/export_evidence.py 后重试。")}</p>`;body.querySelector('.modal-close').onclick=onClose;}
}
