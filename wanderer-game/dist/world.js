import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {constrainPhoto,roadChunkZ,menuShot,frameFov,drivingShot,dinerShot,farewellShot} from './cinematics.js';
import {poseTachyon} from './rig.js';
import {retroMaterial,surfaceTexture,tileBox} from './retro.js';
import {LessonScenes} from './lesson-scenes.js';

export const PLACES = [
  {id:'diner',name:'月亮甜甜圈',en:'MOON DONUTS',z:-65,color:0xe5a1a3},
  {id:'tower',name:'旧水塔',en:'BLUE WATER TOWER',z:-135,color:0x6b9ba3},
  {id:'gas',name:'最后一站加油站',en:'LAST STOP GAS',z:-205,color:0xd8ba6e}
];
export const MEMORIES=[...PLACES,
  {id:'twin',name:'水塔 · 底片17',en:'EASTSIDE WATER',z:-320},
  {id:'arcade',name:'游戏厅 · 底片23',en:'NIGHT ARCADE',z:-390},
  {id:'corner',name:'广告街角 · 底片31',en:'NIGHT OWL',z:-455}
];
const mat=retroMaterial;
const box=(w,h,d,color)=>new T.Mesh(tileBox(new T.BoxGeometry(w,h,d)),typeof color==='object'?color:mat(color));
function put(parent,obj,x,y,z,ry=0){obj.position.set(x,y,z);obj.rotation.y=ry;obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;}
function cyl(r1,r2,h,color,n=8){return new T.Mesh(new T.CylinderGeometry(r1,r2,h,n),mat(color));}
function sign(text,bg='#1d3441',fg='#eee6b4',w=6,h=1.3){
  const c=document.createElement('canvas');c.width=768;c.height=192;
  const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,768,192);ctx.strokeStyle=fg;ctx.lineWidth=7;ctx.strokeRect(12,12,744,168);ctx.fillStyle=fg;ctx.font='bold 70px Impact, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,384,100,700);
  const small=document.createElement('canvas');small.width=256;small.height=64;small.getContext('2d').drawImage(c,0,0,256,64);const texture=new T.CanvasTexture(small);texture.colorSpace=T.SRGBColorSpace;texture.magFilter=T.NearestFilter;
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map:texture,emissiveMap:texture,emissive:0xffffff,emissiveIntensity:.4,roughness:.8}));
}

export class RoadWorld {
  constructor(canvas){
    this.canvas=canvas;this.renderer=new T.WebGLRenderer({canvas,antialias:false,preserveDrawingBuffer:true});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.15;
    this.scene=new T.Scene();this.scene.fog=new T.FogExp2(0x111d38,.009);
    this.camera=new T.PerspectiveCamera(43,1,.1,650);this.camera.position.set(12,6,17);
    this.fill=new T.HemisphereLight(0x9daddd,0x162337,2.5);this.scene.add(this.fill);
    this.sun=new T.DirectionalLight(0xffdec0,2.6);this.sun.position.set(-40,70,35);this.sun.castShadow=true;this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.camera.left=-65;this.sun.shadow.camera.right=65;this.sun.shadow.camera.top=65;this.sun.shadow.camera.bottom=-65;this.sun.shadow.camera.far=180;this.sun.shadow.bias=-.001;this.scene.add(this.sun);this.scene.add(this.sun.target);
    this.neon=new T.PointLight(0xff6fbb,60,28,2);this.neon.position.set(-8,4,3);this.scene.add(this.neon);
    this.ground=new T.Group();this.scene.add(this.ground);this.lamps=[];this.landmarks=[];this.wheels=[];
    this.buildRoad();this.buildScenery();this.buildMemories();this.buildCar();this.buildTachyon();this.buildInfiniteStreet();this.lessons=new LessonScenes(this,{put,box,cyl,sign});this.driveCount=-1;
    this.distance=0;this.mode='menu';this.night=true;this.paused=false;this.elapsed=0;this.targetDistance=0;this.driveResolve=null;this.tachyon.visible=false;this.look=new T.Vector3();this.targetCamera=new T.Vector3();this.targetLook=new T.Vector3();this.shotIndex=null;
    this.menuTravel=0;this.menuClock=0;this.focusShot=null;this.dialogueBeat=0;this.photoAim=constrainPhoto({});this.photoKeys=new Set();this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.setNight(true);this.resize();window.addEventListener('resize',()=>this.resize());
    this.previous=performance.now();this.animate=this.animate.bind(this);requestAnimationFrame(this.animate);
  }
  resize(){this.renderer.setSize(innerWidth,innerHeight);this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();}
  block(parent,x,z,seed=0){
    const g=new T.Group();g.position.set(x,0,z);parent.add(g);const side=Math.sign(x),face=-side;
    const w=9.5,d=11,h=8+(seed%3)*2.7,colors=[0x806453,0x8b8069,0x73726a,0x92775a,0x69776c];
    put(g,box(w,h,d,mat(colors[seed%5],{map:surfaceTexture(seed%3===1?'plaster':'brick')})),0,h/2,0);put(g,box(w+.5,.3,d+.5,0x9a978a),0,h,0);put(g,box(w+.3,.24,d+.3,0x62635e),0,3.05,0);
    if(seed%2===0){put(g,sign('LIVE / FRI','#555b52','#b1afa0',1,.9),face*(w/2+.1),1.2,-2,face*Math.PI/2);put(g,box(.7,.7,1,0x666c64),face*(w/2+.35),h-1.4,2.5);}
    for(let y=5;y<h;y+=2.65)put(g,box(w+.1,.13,d+.1,0xb0a698),0,y-1.1,0);
    const positions=[];for(let y=4.6;y<h-.8;y+=2.65)for(const zz of [-3.6,0,3.6])positions.push([face*(w/2+.03),y,zz]);
    const windowMaterial=mat(seed%2?0x8dabab:0x58717c,{emissive:0xcbb77b,emissiveIntensity:.15});
    const windows=new T.InstancedMesh(new T.BoxGeometry(.08,1.5,1.35),windowMaterial,positions.length),matrix=new T.Matrix4();positions.forEach((p,i)=>windows.setMatrixAt(i,matrix.makeTranslation(...p)));g.add(windows);
    for(const zz of [-3.3,3.3])put(g,box(.1,1.9,2.5,mat(0x39525b,{emissive:0xc7af73,emissiveIntensity:.15})),face*(w/2+.06),1.4,zz);
    put(g,box(.12,2.4,1.2,0x3d484c),face*(w/2+.07),1.2,0);
    const shop=['CORNER DELI','RECORDS','LAUNDRY','BOOKS & CO.','NOODLES'][seed%5];
    put(g,sign(shop,['#445f58','#694953','#4b6174'][seed%3],'#eddfb9',8.2,.7),face*(w/2+.12),2.85,0,face*Math.PI/2);
    const awning=put(g,box(1.5,.17,9.4,[0x706c61,0x866467,0x536b67][seed%3]),face*(w/2+.7),2.55,0);awning.rotation.z=face*.14;
    // Fire escapes, roof furniture and stoops give the blocks a downtown silhouette.
    if(seed%3===0){for(let y=5;y<h;y+=2.7){put(g,box(1.1,.14,3.7,0x343f45),face*(w/2+.65),y-.9,0);for(const zz of [-1.7,1.7])put(g,box(.08,.9,.08,0x343f45),face*(w/2+1.1),y-.5,zz);put(g,box(.08,.08,3.5,0x343f45),face*(w/2+1.1),y,0);}put(g,box(.15,h-3,.15,0x343f45),face*(w/2+.75),(h+3)/2,1.4);}
    put(g,box(2,.7,1.7,0x686f70),0,h+.35,-2);put(g,cyl(.4,.45,1.3,0x6b635d,6),2.5,h+.65,2.5);
    for(let i=0;i<3;i++)put(g,box(.6,.12*(3-i),1.7,0x9c9a8c),face*(w/2+.3+i*.5),.06*(3-i),0);
    return g;
  }
  streetLamp(parent,x,z,lit=false){
    put(parent,cyl(.09,.14,8.5,0x47535a),x,4.25,z);put(parent,box(1.8,.12,.15,0x47535a),x-Math.sign(x)*.8,8.45,z);
    const glow=put(parent,box(.8,.08,.45,mat(0xffe6ba,{emissive:0xffd090,emissiveIntensity:2.5})),x-Math.sign(x)*1.6,8.35,z);this.lamps.push(glow);
    if(lit){const light=new T.PointLight(0xffc981,30,18,2);light.position.set(x-Math.sign(x)*1.6,7.8,z);parent.add(light);this.lamps.push(light);}
  }
  buildInfiniteStreet(){
    this.highway=new T.Group();this.scene.add(this.highway);this.chunks=[];
    for(let i=0;i<12;i++){
      const g=new T.Group();this.highway.add(g);this.chunks.push(g);
      put(g,box(170,.15,96,0x67685c),0,-.18,0);put(g,box(15,.13,96,mat(0x3d4141,{map:surfaceTexture('asphalt')})),0,-.02,0);
      for(const x of [-9,9])put(g,box(3,.22,96,0x92938b),x,.03,0);
      for(const x of [-7,7])put(g,box(.13,.01,96,0xc6c3a5),x,.07,0);
      for(let z=-45;z<48;z+=9)for(const x of [-.14,.14])put(g,box(.13,.02,4,0xddc481),x,.08,z);
      for(const side of [-1,1])for(let j=0;j<4;j++)this.block(g,side*(18+(j%2)*1.2),-36+j*24,(i*4+j+(side>0?2:0))%15);
      this.streetLamp(g,-8.6,-20,i%4===0);this.streetLamp(g,8.6,25,false);
      if(i%3===0){put(g,box(100,.08,10,0x303741),0,.01,2);for(let zz=-1;zz<=5;zz+=2)put(g,box(13,.03,.9,0xc1c2b4),0,.08,zz);}
    }
    this.highway.visible=true;
  }
  addTownDetails(){
    for(let i=0;i<24;i++){const z=25-i*14;this.block(this.ground,19,z,i);if(![-5,-65,-135,-205].some(v=>Math.abs(v-z)<18))this.block(this.ground,-20,z,i+2);}
    for(const z of [-33,-101,-171,-241]){
      put(this.ground,box(130,.07,10,0x303741),0,.025,z);
      for(const offset of [-7,7])for(let x=-6;x<=6;x+=2)put(this.ground,box(1,.03,3,0xd5d2bd),x,.09,z+offset);
      for(const side of [-1,1]){this.block(this.ground,side*42,z-13,4);this.block(this.ground,side*60,z+13,1);}
    }
    for(let i=0;i<15;i++){
      const z=18-i*22;const x=i%2?10.8:-10.8;
      put(this.ground,box(.65,.8,.65,0x596757),x,.4,z);this.tree(x,z, .55);
      if(i%3===0){put(this.ground,cyl(.16,.22,.7,0xa85c4e,6),x-.8,.35,z-3);put(this.ground,box(.6,.13,.18,0xa85c4e),x-.8,.6,z-3);}
      if(i%3===1){put(this.ground,box(.65,.15,2.4,0x7f7360),x,.65,z-4);put(this.ground,box(.12,.6,2.4,0x7f7360),x+.3,.95,z-4);}
    }
  }
  buildRoad(){
    put(this.ground,box(750,.2,950,0x666b58),0,-.2,-250);
    put(this.ground,box(15,.12,850,mat(0x3d4141,{map:surfaceTexture('asphalt')})),0,-.02,-250);
    for(const x of [-8.4,8.4])put(this.ground,box(2.1,.26,850,0x8f9592),x,.04,-250);
    for(const x of [-7,7])put(this.ground,box(.13,.015,850,0xc9c5a9),x,.06,-250);
    for(let z=80;z>-620;z-=9){put(this.ground,box(.15,.02,4,0xf3d985),-.14,.07,z);put(this.ground,box(.15,.02,4,0xf3d985),.14,.07,z);}
    for(let z=40;z>-550;z-=27){
      const x=z%2===0?8.7:-8.7;
      put(this.ground,cyl(.12,.18,9,0x49505b),x,4.5,z);put(this.ground,box(2.5,.14,.17,0x49505b),x-Math.sign(x)*1.1,8.95,z);
      const glow=put(this.ground,box(.95,.1,.5,mat(0xffe6ba,{emissive:0xffcf77,emissiveIntensity:3})),x-Math.sign(x)*2.1,8.87,z);this.lamps.push(glow);
      const light=new T.PointLight(0xffc981,20,17,2);light.position.set(x-Math.sign(x)*2.1,7.8,z);if(Math.round((40-z)/27)%3===0){this.ground.add(light);this.lamps.push(light);}
    }
  }
  tree(x,z,scale=1){const g=new T.Group();put(g,cyl(.17,.3,2.8,0x665646),0,1.4,0);put(g,cyl(0,1.9,3.5,0x315953,5),0,3.6,0);put(g,cyl(0,1.45,3,0x426e5c,5),0,5.1,0);g.scale.setScalar(scale);g.position.set(x,0,z);this.ground.add(g);}
  buildScenery(){
    this.addTownDetails();
    this.home=new T.Group();this.home.position.set(-18,0,-5);this.ground.add(this.home);
    put(this.home,box(9,4.5,7,0xc4b4a0),0,2.25,0);const roof=put(this.home,cyl(0,7,3,0x735760,4),0,5.8,0);roof.rotation.y=Math.PI/4;
    put(this.home,box(1.7,2.8,.08,0x415954),0,1.4,3.55);for(const x of [-2.7,2.7])put(this.home,box(1.6,1.8,.08,mat(0xffdf94,{emissive:0xf5bd60,emissiveIntensity:.7})),x,2.6,3.56);put(this.home,sign('HOME','#394e4c','#eee7be',2.4,.65),0,4,3.65);
    const diner=new T.Group();diner.position.set(-19,0,PLACES[0].z);this.ground.add(diner);this.landmarks.push(diner);
    put(diner,box(12,4.8,8,mat(0xa27068,{map:surfaceTexture('brick')})),0,2.4,0);put(diner,box(13,.5,9,0xbaaa8c),0,5,0);put(diner,box(12.4,.7,1.8,0x6e606b),0,3.4,4.5);
    for(const x of [-4,-1.5,3.8])put(diner,box(2,2.1,.05,mat(0x789f9f,{emissive:0x6eacab,emissiveIntensity:.4})),x,1.9,4.05);
    put(diner,box(1.5,2.6,.07,0x465267),1.15,1.3,4.06);put(diner,sign('MOON DONUTS','#4b3c5c','#f5cfab',8,1.2),0,4.35,4.1);
    const donut=new T.Mesh(new T.TorusGeometry(2,.7,6,12),mat(0xf5b6c9));put(diner,donut,0,8.4,0);put(diner,box(.2,3.3,.2,0x7b6572),0,6.2,0);
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2;const s=put(donut,box(.12,.38,.1,[0xeee8b5,0x885e89,0xe7879d][i%3]),Math.cos(a)*2,Math.sin(a)*2,.63);s.rotation.z=a;}
    const tower=new T.Group();tower.position.set(-20,0,PLACES[1].z);this.ground.add(tower);this.landmarks.push(tower);
    for(const x of [-2.4,2.4])for(const z of [-2.4,2.4]){put(tower,box(.36,9,.36,0x566774),x,4.5,z);const beam=put(tower,box(.18,6.5,.18,0x627581),x/2,4,z);beam.rotation.z=x>0?.65:-.65;}
    put(tower,cyl(3.7,3.7,4,0x779da3,10),0,10,0);put(tower,cyl(0,4.1,2.2,0xa5b6ac,10),0,13.1,0);put(tower,sign('STILL WATER','#567984','#e9e6ba',5.3,1.1),0,10.4,3.76);put(tower,box(5,2.8,4,0xa4a097),5,1.4,-2);
    const gas=new T.Group();gas.position.set(-20,0,PLACES[2].z);this.ground.add(gas);this.landmarks.push(gas);
    put(gas,box(12,4.2,6,0xb3b1a1),0,2.1,-3);put(gas,box(15,.6,10,0xdec17c),0,5.2,1);
    for(const x of [-6,6])put(gas,box(.3,5,.3,0x8b8e82),x,2.5,4.6);
    for(const x of [-3,3]){put(gas,box(1.3,2.4,1,0xb16c69),x,1.2,2);put(gas,box(.9,.6,.06,0x233b44),x,1.7,2.54);put(gas,box(.6,.1,.08,0xe7dba5),x,1.05,2.55);}
    put(gas,sign('LAST STOP','#424f53','#f7dea4',9,1.2),0,5.25,6.06);put(gas,box(.35,8,.35,0x707c77),8,4,4);put(gas,sign('GAS  3.99','#875e64','#f4d7a6',3.5,1.7),8,7.5,4.25);
    this.moon=put(this.scene,new T.Mesh(new T.IcosahedronGeometry(9,1),new T.MeshBasicMaterial({color:0xf2e5bb})),70,65,-230);
    const positions=[];let seed=17;for(let i=0;i<350;i++){seed=(seed*16807)%2147483647;const x=(seed%1000)/1000*600-300;seed=(seed*16807)%2147483647;positions.push(x,40+(seed%1000)/1000*140,-300+(i%17)*20);}
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));this.stars=new T.Points(geo,new T.PointsMaterial({color:0xe7e4ce,size:.6,sizeAttenuation:true}));this.scene.add(this.stars);
  }
  buildMemories(){
    const garage=new T.Group();garage.position.set(-31,0,PLACES[1].z);this.ground.add(garage);
    put(garage,box(6,4,7,mat(0x985543,{map:surfaceTexture('brick')})),0,2,0);put(garage,box(1,6,1,0x71594c),-2,5,-2);put(garage,sign('REPAIR','#4c3b32','#d6c7a0',4,1),0,3,3.55);
    const twin=this.landmarks[1].clone();twin.position.z=MEMORIES[3].z;this.ground.add(twin);this.landmarks.push(twin);
    const kiosk=new T.Group();kiosk.position.set(-31,0,MEMORIES[3].z);this.ground.add(kiosk);put(kiosk,box(6,3.5,7,0xc3a854),0,1.75,0);put(kiosk,box(7,.4,8,0x51757b),0,3.7,0);put(kiosk,sign('SNACKS','#3e5354','#eee0b0',4,1),0,2.7,3.55);
    for(const index of [4,5]){const g=new T.Group();g.position.set(-20,0,MEMORIES[index].z);this.ground.add(g);this.landmarks.push(g);put(g,box(12,7,9,mat(index===4?0x6d736e:0x9a8061,{map:surfaceTexture('brick')})),0,3.5,0);put(g,sign(MEMORIES[index].en,'#35434b','#ddc883',10,2),0,5.2,4.6);for(const x of [-3,3])put(g,box(2.4,3,.1,0x303b44),x,2,4.55);this.block(this.ground,19,MEMORIES[index].z, index);}
    this.block(this.ground,19,MEMORIES[3].z,3);
  }
  buildCar(){
    this.car=new T.Group();this.scene.add(this.car);this.carBody=new T.Group();this.car.add(this.carBody);const g=this.carBody;
    put(g,box(3.4,.65,6.8,0xd1cdc3),0,.85,0);put(g,box(3.5,.28,6.5,0xe4ddc8),0,1.28,0);put(g,box(3.03,.8,2.7,0xbbbbb5),0,1.8,.1);
    put(g,box(2.83,.63,.06,mat(0x263c51,{metalness:.4,roughness:.25})),0,1.85,-1.29,-.0);put(g,box(2.83,.63,.06,0x263c51),0,1.85,1.48);
    for(const x of [-1.53,1.53]){put(g,box(.05,.57,1.05,0x344c60),x,1.85,-.59);put(g,box(.05,.57,1.05,0x344c60),x,1.85,.7);put(g,box(.33,.18,.48,0xb4b9b5),x*1.15,1.48,-1.15);}
    put(g,box(3.38,.22,.15,0x707c81),0,.65,-3.45);put(g,box(2.5,.25,.08,0x384451),0,.98,-3.44);put(g,sign('LITERALLY ME','#28323a','#e5dfbe',1.45,.26),0,.65,3.46);
    for(const x of [-1.8,1.8])for(const z of [-2.15,2.1]){
      const wheel=new T.Mesh(new T.CylinderGeometry(.65,.65,.36,12),mat(0x1b202a));wheel.rotation.z=Math.PI/2;put(g,wheel,x,.65,z);this.wheels.push(wheel);
      const hub=new T.Mesh(new T.CylinderGeometry(.37,.37,.38,8),mat(0x929da5,{metalness:.5}));hub.rotation.z=Math.PI/2;put(g,hub,x,.65,z);this.wheels.push(hub);
    }
    for(const x of [-1.12,1.12]){
      put(g,box(.7,.27,.08,mat(0xffffc9,{emissive:0xffeeb4,emissiveIntensity:4})),x,1.1,-3.43);
      put(g,box(.8,.22,.08,mat(0xe16e79,{emissive:0xf34672,emissiveIntensity:2})),x,1.12,3.43);
      const light=new T.SpotLight(0xffe4b0,80,45,.28,.5,1);light.position.set(x,1.2,-3.5);light.target.position.set(x,.1,-32);g.add(light,light.target);
    }
    // A deliberately stylized stand-in, replaceable with a GLB in the asset panel.
    put(g,box(.6,.65,.45,0x252d41),-.7,1.55,-.12);put(g,new T.Mesh(new T.IcosahedronGeometry(.31,0),mat(0xd8ac87)),-.7,2.03,-.18);put(g,box(.53,.15,.45,0xa58c62),-.7,2.23,-.15);
  }
  buildTachyon(){
    this.tachyon=new T.Group();this.scene.add(this.tachyon);this.tachyonBody=new T.Group();this.tachyon.add(this.tachyonBody);const g=this.tachyonBody;
    put(g,cyl(.48,.72,1.5,0xe8dfd0,7),0,1.3,0);put(g,box(.48,.85,.35,0x59445f),0,1.7,.26);
    for(const x of [-.28,.28]){put(g,box(.22,.62,.25,0x443e50),x,.35,0);put(g,box(.33,.18,.55,0x59484e),x,.13,.13);}
    put(g,new T.Mesh(new T.IcosahedronGeometry(.7,1),mat(0xe6bd9b)),0,2.65,0);
    put(g,new T.Mesh(new T.IcosahedronGeometry(.76,1),mat(0x7b4b47)),0,2.78,-.22);
    for(const x of [-.66,.66])put(g,cyl(.22,.18,1.2,0x814a43,5),x,2.3,-.1);
    for(const x of [-.4,.4]){const ear=put(g,cyl(0,.19,.65,0x7b4b47,4),x,3.45,-.1);ear.rotation.z=-x*.6;}
    for(const x of [-.23,.23]){put(g,box(.15,.15,.05,0x843d64),x,2.7,.62);put(g,box(.06,.06,.04,0xece7d4),x-.025,2.74,.66);}
    put(g,box(.14,.035,.05,0x8e6259),.02,2.4,.63);
    const a=put(g,box(.35,.78,.38,0xe5dccd),-.6,1.9,.24);a.rotation.z=-.8;const b=put(g,box(.32,.83,.35,0xe5dccd),.48,2,.35);b.rotation.z=-.45;
    put(g,new T.Mesh(new T.IcosahedronGeometry(.18,0),mat(0xe6bd9b)),.27,2.39,.54);put(g,new T.Mesh(new T.IcosahedronGeometry(.18,0),mat(0xe6bd9b)),-.3,1.8,.61);
    put(g,box(.12,.4,.12,0xc67779),0,1.9,.48);g.scale.setScalar(1.5);
  }
  setNight(night){
    this.night=night;const c=night?0x192334:0xa8aaa2;this.scene.background=new T.Color(c);this.scene.fog.color.set(c);this.scene.fog.density=night?.009:.005;
    this.fill.color.set(night?0x839bce:0xe5eff0);this.fill.groundColor.set(night?0x192636:0x9b957a);this.fill.intensity=night?1.5:2.7;
    this.sun.intensity=night?.65:2.5;this.sun.color.set(night?0xb2bfff:0xffe0ae);this.neon.intensity=night?25:0;this.moon.visible=night;this.stars.visible=night;
    for(const lamp of this.lamps){if(lamp.isLight)lamp.intensity=night?35:0;else lamp.material.emissiveIntensity=night?3:.2;}
    this.renderer.toneMappingExposure=night?1.25:1.05;
  }
  start(){this.lessons.stop();this.car.visible=true;this.highway.visible=false;this.ground.visible=true;this.focusShot=null;this.mode='stop';this.heading=0;this.distance=0;this.targetDistance=0;this.driveCount=-1;this.tachyon.visible=false;this.shotIndex=null;this.setNight(false);this.clearPhotoInput();this.snapCamera=true;}
  menu(){this.lessons.stop();this.car.visible=true;this.highway.visible=true;this.ground.visible=false;this.focusShot=null;this.mode='menu';this.heading=0;this.distance=0;this.driveResolve?.();this.driveResolve=null;this.tachyon.visible=false;this.shotIndex=null;this.setNight(true);this.clearPhotoInput();this.snapCamera=true;}
  driveTo(distance){this.focusShot=null;this.mode='drive';this.driveCount++;this.driveOrigin=this.distance;this.driveStarted=this.elapsed;this.driveDuration=Math.abs(distance-this.distance)/11;this.snapCamera=true;this.shotIndex=null;this.heading=distance<this.distance?Math.PI:0;this.targetDistance=distance;return new Promise(resolve=>{if(this.driveResolve)this.driveResolve();this.driveResolve=resolve;});}
  driveAway(){const p=this.distance;this.focusShot=null;this.mode='drive-away';this.heading=0;this.targetDistance=p+115;this.lockedCamera=new T.Vector3(-8,3.8,-p+16);this.lockedLook=new T.Vector3(2,1.2,-p-42);this.snapCamera=true;return new Promise(resolve=>this.driveResolve=resolve);}
  revealTachyon(){this.showTachyon();this.tachyon.position.set(6.2,0,-this.distance-15);this.lockedCamera=this.camera.position.clone();this.tachyon.rotation.y=Math.atan2(this.lockedCamera.x-this.tachyon.position.x,this.lockedCamera.z-this.tachyon.position.z);this.mode='reveal';this.snapCamera=true;}
  beginLesson(index){this.mode='lesson';this.focusShot=null;this.car.visible=false;this.ground.visible=false;this.tachyon.visible=false;this.setNight(false);this.lessons.start(index);this.snapCamera=true;}
  endLessons(){this.lessons.stop();this.ground.visible=true;this.car.visible=true;this.setNight(true);this.stop();this.showTachyon();this.snapCamera=true;}
  lessonSnapshot(){this.lessons.update(0);const result=this.renderSnapshot(this.lessons.camera(0));this.lessons.update();return result;}
  arrive(distance){this.distance=distance;this.targetDistance=distance;this.stop();this.focusShot=null;this.snapCamera=true;}
  stop(){this.targetDistance=this.distance;this.mode=this.night&&this.distance<10?'home':'stop';this.shotIndex=null;this.clearPhotoInput();}
  showTachyon(show=true){const home=this.night&&this.distance<10;this.tachyon.visible=show;this.tachyon.position.set(home?-1.5:5.8,0,-this.distance-3);this.tachyon.rotation.y=.3;this.mode=home?'home':show?'character':'stop';this.focusShot=null;}
  frameFarewell(name){this.mode='home';this.focusShot={focus:'farewell',name,start:this.elapsed};if(name==='empty')this.tachyon.visible=false;this.snapCamera=true;}
  frameDiner(){this.stop();this.focusShot={focus:'diner',start:this.elapsed};this.snapCamera=true;}
  directDialogue(speaker,{force=false,index=null}={}){
    if(this.mode==='reveal')this.mode='character';
    this.dialogueBeat++;const focus=speaker==='TACHYON'&&this.tachyon.visible?'tachyon':speaker==='RYAN'?'ryan':'wide';
    if(force||!this.focusShot||this.focusShot.focus!==focus||this.dialogueBeat%2===0){this.focusShot={focus,index:index??this.dialogueBeat%3,start:this.elapsed};this.snapCamera=true;}
  }
  photo(index){this.focusShot=null;this.shotIndex=index;this.mode='photo';this.photoAim=constrainPhoto({});this.clearPhotoInput();}
  clearPhotoInput(){this.photoKeys?.clear();}
  adjustPhoto(yaw=0,pitch=0,fov=0){if(this.mode!=='photo')return;this.photoAim=constrainPhoto({yaw:this.photoAim.yaw+yaw,pitch:this.photoAim.pitch+pitch,fov:this.photoAim.fov+fov});}
  resetPhoto(){this.photoAim=constrainPhoto({});}
  ryanScreenPoint(){const v=new T.Vector3(this.car.position.x,(this.carHeight||2.5)+.7,this.car.position.z).project(this.camera);return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2,visible:v.z<1&&v.z>-1};}
  capturePhoto(rect){
    this.renderer.render(this.scene,this.camera);const c=document.createElement('canvas');c.width=960;c.height=600;const bounds=this.canvas.getBoundingClientRect();const scaleX=this.canvas.width/bounds.width,scaleY=this.canvas.height/bounds.height;
    c.getContext('2d').drawImage(this.canvas,(rect.left-bounds.left)*scaleX,(rect.top-bounds.top)*scaleY,rect.width*scaleX,rect.height*scaleY,0,0,960,600);return c.toDataURL('image/jpeg',.9);
  }
  get driving(){return this.mode==='menu'||(['drive','drive-away'].includes(this.mode)&&Math.abs(this.targetDistance-this.distance)>.2);}
  photoCamera(index,night=false,aim=null){
    const tower=index===1||index===3,camera=new T.PerspectiveCamera(aim?.fov??48,1.6,.1,300),p=MEMORIES[index];camera.position.set(tower?4:0,tower?4.1:3,p.z+(tower?(night||index===3?-22:23):17));camera.lookAt(tower?-22:-19,tower?6:3.5,p.z);if(aim){camera.rotateY(aim.yaw);camera.rotateX(aim.pitch);}camera.updateMatrixWorld();return camera;
  }
  illustrationGeometry(){
    // Correspondences are constructed from scene geometry for teaching, not detected by a model.
    const points=[];const center=new T.Vector3(-20,0,PLACES[1].z);
    for(const x of [-2.4,2.4])for(const z of [-2.4,2.4])for(const y of [.5,3.4,6.2,8.8])points.push(new T.Vector3(x,y,z).add(center));
    for(let i=0;i<10;i++){const a=i/10*Math.PI*2;for(const y of [8,12])points.push(new T.Vector3(Math.cos(a)*3.7,y,Math.sin(a)*3.7).add(center));}
    for(const p of [[0,14.2,0],[-3,10,3.7],[3,10,3.7],[3,2.8,0],[7,2.8,0],[5,0,0]])points.push(new T.Vector3(...p).add(center));
    const project=(p,c)=>{const v=p.clone().project(c);return [(v.x+1)*320,(1-v.y)*200];};
    const day=this.photoCamera(1,false),night=this.photoCamera(1,true);const query=points.map(p=>project(p,night)),ref=points.map(p=>project(p,day)),mask=points.map(()=>true);
    for(let i=0;i<11;i++){query.push([...query[i]]);ref.push([...ref[(i*3+17)%points.length]]);mask.push(false);}
    return {query_xy:query,database_xy:ref,inlier_mask:mask,query_size_wh:[640,400],database_size_wh:[640,400]};
  }
  snapshot(index,night=false){
    const oldNight=this.night;const carVisible=this.car.visible,actorVisible=this.tachyon.visible;this.setNight(night);this.car.visible=false;this.tachyon.visible=false;
    const camera=this.photoCamera(index,night);
    // A readable night reference: retain night colours, expose the contextual buildings.
    if(night){this.fill.intensity=2.5;this.renderer.toneMappingExposure=1.65;}
    const url=this.renderSnapshot(camera);this.car.visible=carVisible;this.tachyon.visible=actorVisible;this.setNight(oldNight);return url;
  }
  renderSnapshot(camera){const oldSize=this.renderer.getSize(new T.Vector2()),ratio=this.renderer.getPixelRatio();this.renderer.setPixelRatio(1);this.renderer.setSize(640,400,false);this.renderer.render(this.scene,camera);const url=this.renderer.domElement.toDataURL('image/jpeg',.9);this.renderer.setPixelRatio(ratio);this.renderer.setSize(oldSize.x,oldSize.y,false);return url;}
  async importModel(kind,file){
    const bytes=await file.arrayBuffer();const model=await new GLTFLoader().parseAsync(bytes,'');return this.mountModel(kind,model);
  }
  async loadAssets(){
    const results=await Promise.allSettled(['car','tachyon'].map(async kind=>{const model=await new GLTFLoader().loadAsync(`./assets/cast/${kind==='car'?'ryan':'tachyon'}.glb`);this.mountModel(kind,model);}));
    return results.map((r,i)=>r.status==='rejected'?`${i===0?'Ryan Car':'Agnes Tachyon'}: ${r.reason.message}`:null).filter(Boolean);
  }
  mountModel(kind,model){
    const obj=model.scene;obj.updateWorldMatrix(true,true);
    const bounds=new T.Box3().setFromObject(obj),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
    if(!Number.isFinite(size.length())||size.length()===0)throw new Error('模型没有可见几何体');
    const wrapper=new T.Group();const scale=kind==='car'?6.8/Math.max(size.x,size.z):4.6/size.y;
    obj.position.sub(center);obj.position.y+=size.y/2;wrapper.add(obj);wrapper.scale.setScalar(scale);
    obj.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(m.isMeshStandardMaterial){m.metalness=0;m.roughness=.8;if(kind==='tachyon'){m.emissiveMap=m.map;m.emissive.set(0xffffff);m.emissiveIntensity=.13;}}}}});
    const parent=kind==='car'?this.car:this.tachyon;const previous=kind==='car'?this.carBody:this.tachyonBody;
    parent.remove(previous);parent.add(wrapper);if(kind==='car'){
      wrapper.rotation.y=Math.PI;this.carBody=wrapper;this.wheels=[];this.carHeight=size.y*scale;
      if(!this.carLights){this.carLights=new T.Group();this.car.add(this.carLights);for(const x of [-1,1]){const light=new T.SpotLight(0xffe4bd,80,40,.28,.5,1);light.position.set(x,1,-3);light.target.position.set(x,.1,-26);this.carLights.add(light,light.target);}}
    }else {this.tachyonBody=wrapper;this.rig=poseTachyon(obj);}
    return model.animations.length;
  }
  animate(now){
    requestAnimationFrame(this.animate);const dt=Math.max(0,Math.min((now-this.previous)/1000,.05));this.previous=now;if(!this.paused)this.elapsed+=dt;
    if(!this.paused){
      if(this.mode==='menu'){this.menuTravel+=dt*22;this.menuClock+=dt;this.distance=0;}
      else if(['drive','drive-away'].includes(this.mode)){
        const delta=this.targetDistance-this.distance;this.distance+=Math.sign(delta)*Math.min(Math.abs(delta),dt*(this.mode==='drive-away'?23:11));
        if(Math.abs(delta)<.1&&this.driveResolve){const fn=this.driveResolve;this.driveResolve=null;if(this.mode!=='drive-away')this.mode='stop';fn();}
      }
      if(this.mode==='photo'){
        const keys=this.photoKeys;this.adjustPhoto(((keys.has('ArrowLeft')?1:0)-(keys.has('ArrowRight')?1:0))*dt*.18,((keys.has('ArrowUp')?1:0)-(keys.has('ArrowDown')?1:0))*dt*.13,((keys.has('Minus')?1:0)-(keys.has('Equal')?1:0))*dt*12);
      }
      for(const w of this.wheels)if(this.driving)w.rotation.x-=dt*13;
    }
    if(this.mode==='menu')this.chunks.forEach((g,i)=>g.position.z=roadChunkZ(i,this.menuTravel));
    this.car.position.set(this.mode==='menu'?1.3:this.mode==='home'?-5:2,Math.sin(this.elapsed*12)*(this.driving?.018:.003),-this.distance);
    this.car.rotation.y=(this.heading||0)+(this.driving?Math.sin(this.elapsed*.7)*.009:0);
    this.sun.position.set(-40,70,-this.distance+35);this.sun.target.position.set(0,0,-this.distance);this.neon.position.set(-6,4,-this.distance+2);
    this.moon.position.z=-this.distance-230;this.stars.position.z=-this.distance;
    const drift=this.reducedMotion?0:Math.sin(this.elapsed*.35);
    let fov=43;this.camera.clearViewOffset();
    if(this.mode==='lesson'){
      this.lessons.update();const c=this.lessons.camera(this.lessons.progress,innerWidth/innerHeight);this.targetCamera.copy(c.position);this.targetLook.copy(c.userData.target);fov=c.fov;this.shotName='AGNES / '+this.lessons.index;
    }else if(this.mode==='drive-away'){
      this.targetCamera.copy(this.lockedCamera);this.targetLook.copy(this.lockedLook);fov=48;this.shotName='LOCKED-OFF / GOODBYE';
    }else if(this.mode==='reveal'){
      this.targetCamera.copy(this.lockedCamera);this.targetLook.copy(this.tachyon.position).add(new T.Vector3(0,2.7,0));fov=40;this.shotName='REVERSE / REVEAL';
    }else if(this.mode==='drive'){
      const shot=drivingShot(this.driveCount,this.distance,this.driveOrigin,(this.elapsed-this.driveStarted)/this.driveDuration,this.heading,this.reducedMotion);this.targetCamera.set(...shot.position);this.targetLook.set(...shot.target);fov=shot.fov;this.shotName=shot.name;
    }else if(this.mode==='photo'){
      const c=this.photoCamera(this.shotIndex,false,this.photoAim);this.targetCamera.copy(c.position);this.targetLook.copy(c.position).addScaledVector(c.getWorldDirection(new T.Vector3()),30);fov=this.photoAim.fov;
      if(this.photoFrame){const r=this.photoFrame;fov=frameFov(fov,r.height,innerHeight);this.camera.setViewOffset(innerWidth,innerHeight,innerWidth/2-r.left-r.width/2,innerHeight/2-r.top-r.height/2,innerWidth,innerHeight);}
    }else if(this.mode==='menu'){
      const shot=menuShot(this.menuClock);const t=this.reducedMotion?.5:shot.progress;
      this.targetCamera.set(...shot.position).addScaledVector(new T.Vector3(...shot.drift),t).add(this.car.position);
      this.targetLook.set(...shot.target).add(this.car.position);
      const right=new T.Vector3().subVectors(this.targetLook,this.targetCamera).cross(new T.Vector3(0,1,0)).normalize();this.targetLook.addScaledVector(right,-Math.min(3.2,innerWidth/innerHeight*2));
      if(this.lastMenuShot!==shot.index){this.snapCamera=true;this.lastMenuShot=shot.index;}
      this.shotName=shot.name;
    }else if(this.focusShot){
      const {focus,index,start}=this.focusShot,t=this.reducedMotion?0:Math.min((this.elapsed-start)/9,1);
      if(focus==='diner'){
        const shot=dinerShot(PLACES[0].z,(this.elapsed-start)/3.6,innerWidth/innerHeight,this.reducedMotion);this.targetCamera.set(...shot.position);this.targetLook.set(...shot.target);fov=shot.fov;
      }else if(focus==='farewell'){
        const shot=farewellShot(this.focusShot.name,this.distance,innerWidth/innerHeight);this.targetCamera.set(...shot.position);this.targetLook.set(...shot.target);fov=shot.fov;
      }else if(focus==='tachyon'){
        const p=this.tachyon.position;const positions=[[3,3.1,8],[-4,3.4,8],[5.5,4.8,10]];this.targetCamera.set(...positions[index]).add(p);this.targetCamera.x+=t*.65;this.targetLook.copy(p).add(new T.Vector3(0,2.7,0));fov=38;
      }else if(focus==='ryan'){
        const positions=[[7,3.2,9],[-6,2.7,-10],[9,4.1,3]];this.targetCamera.set(...positions[index]).add(this.car.position);this.targetCamera.z+=t*1.2;this.targetLook.copy(this.car.position).add(new T.Vector3(0,1.3,0));fov=40;
      }else{this.targetCamera.set(11+drift,7,-this.distance+16);this.targetLook.set(-6,2,-this.distance-6);}
    }else if(this.mode==='home'){
      this.targetCamera.set(10,7,17);this.targetLook.set(-9,2,-5);
    }else if(this.mode==='character'){
      this.targetCamera.set(12+drift*.5,5.1,-this.distance+10);this.targetLook.set(4,2.7,-this.distance-2.5);
    }else{
      this.targetCamera.set(9+drift,5.5,-this.distance+13);this.targetLook.set(-4,1.8,-this.distance-8);
    }
    if(!['photo','lesson','reveal','drive-away'].includes(this.mode)&&!['farewell','diner'].includes(this.focusShot?.focus)){const fit=Math.max(1,1.25/(innerWidth/innerHeight));this.targetCamera.sub(this.targetLook).multiplyScalar(fit).add(this.targetLook);this.targetCamera.x=T.MathUtils.clamp(this.targetCamera.x,-9.7,9.7);}
    const speed=this.snapCamera?1:1-Math.exp(-dt*(this.mode==='photo'?8:1.8));this.camera.position.lerp(this.targetCamera,speed);this.look.lerp(this.targetLook,speed);this.camera.lookAt(this.look);this.camera.fov=T.MathUtils.lerp(this.camera.fov,fov,speed);this.camera.updateProjectionMatrix();this.snapCamera=false;
    if(this.tachyon.visible){if(this.rig)this.rig.update(this.elapsed);else this.tachyonBody.position.y=Math.sin(this.elapsed*1.65)*.015;}
    for(let i=0;i<this.lamps.length;i++){const lamp=this.lamps[i],factor=this.reducedMotion?1:1+.025*Math.sin(this.elapsed*2.3+i*1.71)+.012*Math.sin(this.elapsed*7.1+i);if(lamp.isLight)lamp.intensity=this.night?30*factor:0;else lamp.material.emissiveIntensity=(this.night?2.5:.2)*factor;}
    this.canvas.dataset.camera=this.mode==='drive-away'?'locked-off':this.mode==='lesson'?'lesson':this.mode==='reveal'?'reverse-reveal':this.focusShot?.focus==='farewell'?'farewell-'+this.focusShot.name:this.focusShot?.focus==='diner'?'diner-closeup':this.focusShot?'dialogue-'+this.focusShot.focus:['drive','menu'].includes(this.mode)?this.shotName:this.mode;this.canvas.dataset.actorVisible=String(this.tachyon.visible);this.canvas.dataset.night=String(this.night);
    this.renderer.render(this.scene,this.camera);this.onFrame?.();
  }
}
