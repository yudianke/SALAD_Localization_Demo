import * as T from 'three';
import {retroMaterial,surfaceTexture} from './retro.js';
import {SnowCover} from './snow.js';

export const LESSONS=[
  {id:'occlusion',title:'店还在，只是公交车先到了。',en:'THE BUS IS NOT THE PLACE.',line:'遮挡会藏住局部线索。DINOv2-SALAD 的全局表征与聚合可能帮助保留其余场景信息，但仍需要几何证据。',phases:['留意屋顶、窗框与路口。','公交车经过店面：部分窗框和入口被挡住了。','车开走了，店面没有移动。'],evidence:'屋顶与周边结构仍在',button:'看昼夜变化'},
  {id:'lighting',title:'换的是光，不是地点。',en:'SAME CORNER. DIFFERENT LIGHT.',line:'亮度、阴影和颜色会改变外观。更稳健的表征有望减轻这些变化；这不是“夜间必胜”的保证。',phases:['白天：记录建筑与周围的关系。','入夜：亮度和颜色正在改变。','夜里：窗框、屋顶和街角的关系仍然保留。'],evidence:'固定结构 / 同一世界坐标',button:'看季节变化'},
  {id:'season',title:'树叶换季，街角没搬家。',en:'SPRING BECOMES WINTER.',line:'植被与积雪会改变显著区域。看整体布局，而不是把某片绿色当作地点身份；极端变化仍可能让检索失败。',phases:['春天：绿叶围住了店面。','雪慢慢落在屋顶、窗台和树冠上。','冬天：积雪覆盖外观，屋顶与邻楼的位置关系仍然保留。'],evidence:'建筑关系稳定，季节外观变化',button:'看重复广告牌'},
  {id:'aliasing',title:'同一个广告，两个街区。',en:'SAME SIGN. WRONG STREET.',line:'广告牌可以重复，水塔也可以相似。SALAD 只提供候选；再看周围建筑，检查局部匹配是否在空间上共同支持同一地点。',phases:['近看，两块广告牌一模一样。','拉远：广告牌下面是什么？','红砖修理铺与黄色售货亭不在同一个街区。'],evidence:'重复标牌不等于地点一致',button:'用这些线索重新选择'}
];

export function lessonCamera(index,progress=1,reduced=false,aspect=1.6){
  const p=reduced?1:T.MathUtils.smoothstep(progress,0,1),alias=index===3;
  const c=new T.PerspectiveCamera(alias?40:46,aspect,.1,500);
  const target=new T.Vector3(160+(alias?12:0),alias?2.8:1.2,0);
  c.position.set(160+(alias?4+25*p:23),alias?9+9*p:10,alias?16+40*p:33);
  // Fit around the actual scene focal point; a point 30 units down the ray crops narrow screens.
  c.position.sub(target).multiplyScalar(Math.max(1,1.7/aspect)).add(target);
  c.lookAt(target);c.userData.target=target;c.updateMatrixWorld();return c;
}

export class LessonScenes {
  constructor(world,{put,box,cyl,sign}){
    this.world=world;this.group=new T.Group();this.group.position.x=160;world.scene.add(this.group);this.group.visible=false;this.duration=9;
    put(this.group,box(85,.2,65,retroMaterial(0x77766c,{map:surfaceTexture('asphalt')})),0,-.15,0);
    put(this.group,box(80,.16,13,0x353c42),0,0,10);put(this.group,box(80,.2,2,0x99978c),0,.1,2.5);
    this.districtLabels=new T.Group();this.group.add(this.districtLabels);
    put(this.districtLabels,sign('STREET A','#3a4548','#ebddb0',8,1.1),-3,8.15,2);
    put(this.districtLabels,sign('STREET B','#3a4548','#ebddb0',8,1.1),27,8.15,2);
    // The gap marks two juxtaposed street samples, not adjacent shops on one block.
    put(this.districtLabels,box(3,.28,30,0x303844),13.5,.3,0);
    const shop=(x,color,text)=>{const g=new T.Group();g.position.x=x;this.group.add(g);put(g,box(12,7,7,retroMaterial(color,{map:surfaceTexture('brick')})),0,3.5,-2);put(g,box(12.6,.4,8,0x8e8d7f),0,7.2,-2);for(const xx of [-3.8,0,3.8]){put(g,box(2.3,2,.1,0x414d50),xx,4,1.55);put(g,box(2.5,.16,.3,0xbdb69b),xx,2.95,1.65);}put(g,sign(text,'#384744','#e6d8a8',10,1.2),0,6.1,1.65);return g;};
    this.store=shop(0,0x947565,'CORNER RECORDS');this.other=shop(24,0x707b82,'CORNER RECORDS');this.other.visible=false;
    this.red=put(this.group,box(6,3.5,5,retroMaterial(0x8c4c3c,{map:surfaceTexture('brick')})),-11,1.75,-2);put(this.red,sign('REPAIR','#493a31','#ded3a5',4,1),0,.2,2.55);
    this.kiosk=put(this.group,box(4,3.5,4,0xb59d4f),34,1.75,-1);this.kiosk.visible=false;
    this.adA=put(this.group,sign('NIGHT OWL 24H','#364959','#f0cd7e',9,3.4),0,10.1,-1.5);this.adB=this.adA.clone();this.adB.position.x=24;this.group.add(this.adB);
    this.bus=new T.Group();this.group.add(this.bus);put(this.bus,box(13,3.7,3.2,0xb88c44),0,2.5,0);put(this.bus,box(13,.6,3.4,0x577574),0,1.4,0);
    for(const x of [-4.6,-2.3,0,2.3,4.6])put(this.bus,box(1.8,1.3,3.25,0x31424c),x,3.2,0);
    for(const x of [-4.5,4.5])for(const z of [-1.6,1.6]){const wheel=put(this.bus,cyl(.75,.75,.3,0x25282a,10),x,.85,z);wheel.rotation.x=Math.PI/2;}
    put(this.bus,sign('NOT YOUR DESTINATION','#23383c','#e6d5a1',8,.65),0,4.55,1.7);
    this.leaves=[];
    for(const x of [-15,12]){put(this.group,cyl(.2,.4,7,0x64584a),x,3.5,0);const leaf=put(this.group,new T.Mesh(new T.IcosahedronGeometry(3.1,0),retroMaterial(0x6e8051,{transparent:true})),x,7.5,0);this.leaves.push(leaf);}
    this.snowCover=new SnowCover(this.group,[
      {x:0,y:7.41,z:-2,width:12.75,depth:8.15},
      {x:-11,y:3.51,z:-2,width:6.15,depth:5.15},
      ...[-3.8,0,3.8].map(x=>({x,y:3.04,z:1.65,width:2.55,depth:.4}))
    ],[[-15,7.5,0],[12,7.5,0]]);
    this.snow=put(this.group,box(80,.07,40,retroMaterial(0xd3d7d1,{transparent:true,opacity:0})),0,.16,-13);
    const positions=[];for(let i=0;i<160;i++)positions.push((i*17%67)-30,3+i%17,(i*13%43)-20);
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));this.flakes=new T.Points(geo,new T.PointsMaterial({color:0xe6e6d8,size:.12,transparent:true,opacity:0}));this.group.add(this.flakes);
  }
  start(index){this.progressSource=null;this.index=index;this.started=this.world.elapsed;this.group.visible=true;this.update(0);}
  stop(){this.progressSource=null;this.group.visible=false;}
  get progress(){return this.progressSource?this.progressSource():Math.min(1,Math.max(0,(this.world.elapsed-this.started)/this.duration));}
  update(progress=this.progress){
    const w=this.world,p=w.reducedMotion?(progress<.5?0:1):progress,id=LESSONS[this.index].id;
    this.phase=progress<.28?0:progress<.72?1:2;
    this.bus.visible=id==='occlusion';this.bus.position.set(-27+54*p,0,8);this.other.visible=this.kiosk.visible=id==='aliasing';this.adA.visible=this.adB.visible=this.districtLabels.visible=id==='aliasing';
    const winter=id==='season'?T.MathUtils.smoothstep(p,.15,.8):0;
    this.snowCover.update(winter);
    this.snow.material.opacity=winter*.85;this.flakes.material.opacity=winter*.8;this.flakes.position.y=w.reducedMotion?0:-((w.elapsed-this.started)*1.4%3);
    for(const leaf of this.leaves){leaf.material.opacity=1-winter*.58;leaf.material.color.set(0x6e8051).lerp(new T.Color(0x746b58),winter);}
    const mix=id==='lighting'?T.MathUtils.smoothstep(p,.15,.8):0;w.night=mix>.5;
    const sky=new T.Color(0xa8aaa2).lerp(new T.Color(0x151e32),mix);w.scene.background.copy(sky);w.scene.fog.color.copy(sky);
    w.fill.intensity=2.5-mix*1.3;w.sun.intensity=2.5-mix*2;w.neon.intensity=0;w.moon.visible=w.stars.visible=false;
    w.sun.position.set(140,60,30);w.sun.target.position.set(160,0,0);
  }
  camera(progress=this.progress,aspect=1.6){return lessonCamera(this.index,progress,this.world.reducedMotion,aspect);}
  evidence(){
    const anchors=this.index===3?[[0,10,-1.5,'重复广告'],[24,10,-1.5,'重复广告'],[-11,3,-1,'修理铺'],[34,3,-1,'售货亭']]:[[-6,7.4,1.5,'屋顶'],[5.8,7.4,1.5,'轮廓'],[-11,3.5,0,'邻楼']];
    return anchors.map(([x,y,z,label])=>{const v=new T.Vector3(x+160,y,z).project(this.world.camera);return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2,label,visible:v.z>-1&&v.z<1};});
  }
}
