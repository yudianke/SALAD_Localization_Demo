import * as T from 'three';

// Separate snow geometry keeps the original roofs and foliage visible while cover builds up.
export class SnowCover {
  constructor(parent,roofs,trees){
    this.group=new T.Group();parent.add(this.group);this.layers=[];
    const material=()=>new T.MeshStandardMaterial({color:0xe8ece8,roughness:1,flatShading:true,transparent:true,opacity:0,depthWrite:false});
    for(const {x,y,z,width,depth} of roofs){
      const geometry=new T.BoxGeometry(width,1,depth);geometry.translate(0,.5,0);
      const mesh=new T.Mesh(geometry,material());mesh.position.set(x,y,z);mesh.receiveShadow=true;this.group.add(mesh);
      this.layers.push({mesh,kind:'roof',delay:.12});
    }
    const crown=new T.IcosahedronGeometry(3.15,1),a=crown.attributes.position,top=[];
    for(let i=0;i<a.count;i+=3){
      if((a.getY(i)+a.getY(i+1)+a.getY(i+2))/3<.55)continue;
      for(let j=0;j<3;j++)top.push(a.getX(i+j),a.getY(i+j),a.getZ(i+j));
    }
    const cap=new T.BufferGeometry();cap.setAttribute('position',new T.Float32BufferAttribute(top,3));cap.computeVertexNormals();crown.dispose();
    for(const [x,y,z] of trees){
      const mesh=new T.Mesh(cap,material());mesh.position.set(x,y,z);mesh.receiveShadow=true;this.group.add(mesh);
      this.layers.push({mesh,kind:'tree',delay:.25});
    }
    this.update(0);
  }
  update(amount){
    this.amount=T.MathUtils.clamp(amount,0,1);this.group.visible=this.amount>0;
    for(const {mesh,kind,delay} of this.layers){
      const p=T.MathUtils.smoothstep(this.amount,delay,1);mesh.visible=p>0;mesh.material.opacity=p;
      if(kind==='roof')mesh.scale.set(.35+.65*p,.015+.45*p,.35+.65*p);
      else mesh.scale.setScalar(1+p*.045);
    }
  }
}
