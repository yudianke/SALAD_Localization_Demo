export const CHASE_SECONDS=3.5;
export function evadePosition(pointer,bounds,button,previous){
  const margin=8,maxX=Math.max(margin,bounds.width-button.width-margin),maxY=Math.max(margin,bounds.height-button.height-margin);
  const corners=[{x:margin,y:margin},{x:maxX,y:margin},{x:margin,y:maxY},{x:maxX,y:maxY}];
  return corners.sort((a,b)=>Math.hypot(b.x+button.width/2-pointer.x,b.y+button.height/2-pointer.y)-Math.hypot(a.x+button.width/2-pointer.x,a.y+button.height/2-pointer.y))[0]||previous;
}
export function mountDecision(arena,button,{clock,reduced,commit}){
  let began=null,ready=reduced,position={x:0,y:0},disposed=false,lastMove=-1;
  const hint=arena.querySelector('[data-decision-hint]');
  const unlock=()=>{ready=true;button.setAttribute('aria-disabled','false');button.classList.add('catchable');hint.textContent='好吧。这次让你自己决定。';arena.dataset.state='ready';};
  const place=()=>{const r=arena.getBoundingClientRect(),b=button.getBoundingClientRect();position={x:Math.max(8,r.width-b.width-12),y:36};button.style.left=position.x+'px';button.style.top=position.y+'px';};
  place();button.setAttribute('aria-disabled',String(!ready));arena.dataset.state=ready?'ready':'waiting';
  const dodge=(x,y)=>{const t=clock();if(ready||disposed||t-lastMove<.15)return;if(began===null)began=t;lastMove=t;const r=arena.getBoundingClientRect(),b=button.getBoundingClientRect();position=evadePosition({x:x-r.left,y:y-r.top},r,b,position);button.style.left=position.x+'px';button.style.top=position.y+'px';arena.dataset.state='chasing';hint.textContent='导航似乎不太想让你自己决定……';};
  arena.onpointermove=e=>{if(e.pointerType!=='mouse'||ready)return;const b=button.getBoundingClientRect();if(Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)<150)dodge(e.clientX,e.clientY);};
  button.onpointerdown=e=>{if(e.pointerType!=='mouse')unlock();};
  button.onkeydown=e=>{if(['Enter',' '].includes(e.key))unlock();};
  button.onfocus=()=>{if(button.matches(':focus-visible'))unlock();};
  button.onclick=e=>{if(!ready){dodge(e.clientX,e.clientY);return;}dispose();commit();};
  const resize=()=>place();window.addEventListener('resize',resize);
  function dispose(){disposed=true;window.removeEventListener('resize',resize);arena.onpointermove=null;button.onpointerdown=button.onkeydown=button.onfocus=button.onclick=null;}
  if(ready)unlock();
  return {update(){if(!disposed&&!ready&&began!==null&&clock()-began>=CHASE_SECONDS)unlock();},dispose};
}
