import {t} from './i18n.js';
export const CHASE_SECONDS=6;
export const CHASE_START_TRAVEL=48;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const gap=(pointer,position,size)=>Math.hypot(Math.max(0,Math.abs(pointer.x-position.x-size.width/2)-size.width/2),Math.max(0,Math.abs(pointer.y-position.y-size.height/2)-size.height/2));
const limits=(bounds,size)=>{
  const freeX=Math.max(0,bounds.width-size.width),freeY=Math.max(0,bounds.height-size.height);
  return {left:Math.min(16,freeX/2),right:Math.max(freeX/2,freeX-16),top:Math.min(80,freeY/2),bottom:Math.max(freeY/2,freeY-16)};
};
export const chaseSpeed=distance=>75+825*Math.pow(clamp(1-distance/320,0,1),2);

// Integrate a continuous escape path in viewport coordinates, reflecting at the edges.
export function evadePosition(pointer,bounds,button,previous,dt=1/60,phase=0){
  const b=limits(bounds,button),x=clamp(previous.x,b.left,b.right),y=clamp(previous.y,b.top,b.bottom);
  const dx=x+button.width/2-pointer.x,dy=y+button.height/2-pointer.y,d=Math.hypot(dx,dy)||1;
  const distance=gap(pointer,{x,y},button),proximity=clamp(1-distance/320,0,1),angle=phase*1.2+Math.sin(phase*1.7)*.8;
  const away=.35+proximity*2.8;
  let vx=Math.cos(angle)+dx/d*away,vy=Math.sin(angle)+dy/d*away;
  const blend=1-Math.exp(-Math.max(0,dt)*8);
  vx=(previous.vx??-.8)*(1-blend)+vx*blend;vy=(previous.vy??-.6)*(1-blend)+vy*blend;
  const length=Math.hypot(vx,vy)||1;vx/=length;vy/=length;
  const travel=chaseSpeed(distance)*clamp(dt,0,.05);
  let nextX=x+vx*travel,nextY=y+vy*travel;
  if(nextX<b.left||nextX>b.right){vx=-vx;nextX=clamp(nextX<b.left?2*b.left-nextX:2*b.right-nextX,b.left,b.right);}
  if(nextY<b.top||nextY>b.bottom){vy=-vy;nextY=clamp(nextY<b.top?2*b.top-nextY:2*b.bottom-nextY,b.top,b.bottom);}
  return {x:nextX,y:nextY,vx,vy};
}

export function mountDecision(arena,button,{clock,reduced,commit,isPaused=()=>false,initialPointer=null}){
  let began=null,lastTime=clock(),ready=false,disposed=false,stationary=reduced,armed=!initialPointer;
  let position={x:0,y:0,vx:-.8,vy:-.6},pointer={x:-1000,y:-1000},size={width:210,height:48},layer=null;
  const home=button.parentElement,hint=arena.querySelector('[data-decision-hint]'),note=arena.querySelector('[data-decision-note]');
  const bounds=()=>({width:window.innerWidth,height:window.innerHeight});
  const place=()=>{button.style.left='';button.style.top='';};
  const paint=()=>{button.style.left=position.x+'px';button.style.top=position.y+'px';};
  const detach=()=>{
    const rect=button.getBoundingClientRect();size={width:rect.width,height:rect.height};position={...position,x:rect.left,y:rect.top};
    layer=document.createElement('div');layer.className='decision-chase-layer';document.body.append(layer);layer.append(button);
    button.classList.add('decision-runner');button.style.width=size.width+'px';paint();
  };
  const dock=()=>{
    if(layer){home.append(button);layer.remove();layer=null;}
    button.classList.remove('decision-runner');button.style.width='';place();
  };
  const begin=(accessible=false)=>{
    if(disposed||ready||began!==null||isPaused())return;
    began=lastTime=clock();stationary=reduced||accessible;arena.dataset.state='chasing';
    hint.textContent=t("导航似乎不太想让你自己决定……");
    note.textContent=stationary?t("稍等 6 秒，导航才肯交还选择权。"):t("追上它？鼠标越近，它就跑得越快。");
    if(!stationary)detach();
  };
  const move=e=>{
    if(e.pointerType!=='mouse'||ready||disposed||isPaused())return;
    pointer={x:e.clientX,y:e.clientY};
    // A reveal click or tiny cursor drift must not launch the next screen's chase.
    if(!armed){
      if(Math.hypot(pointer.x-initialPointer.x,pointer.y-initialPointer.y)<CHASE_START_TRAVEL)return;
      armed=true;
    }
    if(began===null){const rect=button.getBoundingClientRect();if(gap(pointer,{x:rect.left,y:rect.top},rect)<220)begin();}
  };
  const resize=()=>{
    if(disposed)return;
    if(!layer){place();return;}
    const rect=button.getBoundingClientRect();size={width:rect.width,height:rect.height};
    position=evadePosition(pointer,bounds(),size,position,0);paint();
  };
  place();button.setAttribute('aria-disabled','true');arena.dataset.state='waiting';
  note.textContent=reduced?t("点击自己的判断，等待导航交还选择权。"):t("靠近自己的判断试试看；也可使用键盘或触屏。");
  button.onpointerdown=e=>{if(e.pointerType!=='mouse')begin(true);};
  button.onkeydown=e=>{if(['Enter',' '].includes(e.key)){if(!ready)e.preventDefault();begin(true);}};
  button.onclick=e=>{if(disposed||isPaused())return;if(!ready){begin(e.detail===0);return;}dispose();commit();};
  window.addEventListener('pointermove',move);window.addEventListener('resize',resize);
  function dispose(){
    if(disposed)return;disposed=true;dock();
    window.removeEventListener('pointermove',move);window.removeEventListener('resize',resize);
    button.onpointerdown=button.onkeydown=button.onclick=null;
  }
  return {update(){
    if(disposed)return;const now=clock(),dt=Math.max(0,now-lastTime);lastTime=now;
    if(isPaused()||ready||began===null)return;
    if(layer&&dt>0){position=evadePosition(pointer,bounds(),size,position,dt,now-began);paint();}
    if(now-began>=CHASE_SECONDS){
      dock();ready=true;button.setAttribute('aria-disabled','false');button.classList.add('catchable');
      arena.dataset.state='ready';hint.textContent=t("好吧。这次让你自己决定。");note.textContent=t("开个玩笑，不过你真的要相信自己吗？");
      if(stationary)button.focus({preventScroll:true});
    }
  },dispose};
}
