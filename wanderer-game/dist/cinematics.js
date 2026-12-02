export const PHOTO_LIMITS={yaw:0.22,pitch:0.12,minFov:38,maxFov:58};
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function constrainPhoto({yaw=0,pitch=0,fov=48}){
  return {yaw:clamp(yaw,-PHOTO_LIMITS.yaw,PHOTO_LIMITS.yaw),pitch:clamp(pitch,-PHOTO_LIMITS.pitch,PHOTO_LIMITS.pitch),fov:clamp(fov,PHOTO_LIMITS.minFov,PHOTO_LIMITS.maxFov)};
}
// Only distant road chunks wrap. Travel, car and camera never teleport.
export function roadChunkZ(index,travel,length=96,count=12){const span=length*count;return ((index*length+travel+span/2)%span+span)%span-span/2;}
export const MENU_SHOTS=[
  {name:'REAR QUARTER',position:[9,3.4,12],target:[0,1.1,0],drift:[-1.5,.35,-2]},
  {name:'FRONT TRACKING',position:[-7,2.2,-12],target:[0,1.2,-.5],drift:[2,.4,1]},
  {name:'SIDE PROFILE',position:[12,2.6,2],target:[0,1.2,0],drift:[-1,.2,-4]},
  {name:'HIGH PURSUIT',position:[-8,11,13],target:[0,1,0],drift:[3,-2,-2]},
  {name:'LOW PASS',position:[6,1.5,-7],target:[0,1.2,-.5],drift:[1.5,.25,3]}
];
export function menuShot(time){time=Math.max(0,Number.isFinite(time)?time:0);const duration=8,index=Math.floor(time/duration)%MENU_SHOTS.length;return {...MENU_SHOTS[index],index,progress:(time%duration)/duration};}

// Expand the full canvas frustum so the inset photograph has its requested FOV.
export function frameFov(fov,frameHeight,viewportHeight){return 2*Math.atan(Math.tan(fov*Math.PI/360)*viewportHeight/frameHeight)*180/Math.PI;}

export const DRIVE_SHOTS=['SIDE TRACK','LOW FRONT','STREET CORNER','HIGH PURSUIT','SLOW PULLBACK'];
// A short recognition insert keeps the storefront and rooftop donut together.
export function dinerShot(z,progress,aspect=16/9,reduced=false){
  const p=reduced?0:clamp(progress,0,1),push=p*p*(3-2*p)*.025;
  const target=[-19,5.2,z+1],position=[-10,5.8,z+17],fit=Math.max(1,1/aspect)*(1-push);
  return {position:position.map((v,i)=>target[i]+(v-target[i])*fit),target,fov:44};
}
// Repeat the Agnes composition exactly after the reverse shot, now with an empty frame.
export function farewellShot(name,distance,aspect=16/9){
  const ryan=name==='ryan',position=ryan?[-4.8,2.1,-distance+8]:[2,3.4,-distance+5],target=ryan?[-5.5,1.4,-distance+1.3]:[-1.5,2.3,-distance-3];
  const fit=Math.max(1,1.25/aspect);
  return {position:position.map((v,i)=>target[i]+(v-target[i])*fit),target,fov:ryan?17:38};
}
export function drivingShot(index,distance,origin,progress,heading=0,reduced=false){
  const p=reduced?.5:Math.max(0,Math.min(1,progress)),forward=heading?1:-1,z=-distance;
  const positions=[[9,2.8,z+forward*1.5],[-5,1.7,z+forward*13],[9.5,3.5,-origin+forward*24],[0,15,z-forward*8],[7,5+p*3,z-forward*(14+p*12)]];
  return {name:DRIVE_SHOTS[index%5],position:positions[index%5],target:[2,1.3,z+forward*2],fov:index%5===1?46:43};
}
