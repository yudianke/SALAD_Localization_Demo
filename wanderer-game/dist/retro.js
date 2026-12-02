import * as T from 'three';

const maps=new Map();
// Original, code-drawn 64px textures. Nearest filtering keeps the pixels in the
// world; UI text and evidence photographs retain their native resolution.
export function surfaceTexture(kind='plaster'){
  if(maps.has(kind))return maps.get(kind);
  const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d');
  let seed=kind==='brick'?41:97;const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  ctx.fillStyle=kind==='asphalt'?'#a4a4a4':'#dddddd';ctx.fillRect(0,0,64,64);
  if(kind==='brick'){
    ctx.fillStyle='#777771';ctx.fillRect(0,0,64,64);
    for(let y=0;y<64;y+=8)for(let x=-16;x<64;x+=16){const xx=x+(y%16?8:0),v=156+Math.floor(random()*70);ctx.fillStyle=`rgb(${v},${v-5},${v-12})`;ctx.fillRect(xx+1,y+1,14,6);}
  }
  for(let i=0;i<1800;i++){const v=Math.floor(random()*255);ctx.fillStyle=`rgba(${v},${v},${v},${kind==='asphalt'?.28:.13})`;ctx.fillRect(Math.floor(random()*64),Math.floor(random()*64),1+Math.floor(random()*2),1);}
  for(let i=0;i<12;i++){ctx.fillStyle='#292c2930';ctx.fillRect(random()*64,random()*64,2+random()*7,3+random()*19);}
  if(kind==='asphalt'){ctx.strokeStyle='#464747';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(3,12);ctx.lineTo(20,16);ctx.lineTo(24,30);ctx.lineTo(43,37);ctx.lineTo(48,58);ctx.stroke();}
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter;map.minFilter=T.NearestMipmapNearestFilter;map.wrapS=map.wrapT=T.RepeatWrapping;maps.set(kind,map);return map;
}
export function retroMaterial(color,extra={}){return new T.MeshStandardMaterial({color,map:surfaceTexture(),roughness:1,metalness:0,flatShading:true,...extra});}
export function tileBox(geometry){
  const {width:w,height:h,depth:d}=geometry.parameters,uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++){const face=Math.floor(i/4);const sx=face<2?d:w,sy=face<2?h:face<4?d:h;uv.setXY(i,uv.getX(i)*sx/4,uv.getY(i)*sy/4);}
  return geometry;
}
