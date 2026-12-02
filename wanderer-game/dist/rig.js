import * as T from 'three';

function aim(bone,child,target){
  bone.updateWorldMatrix(true,true);
  const origin=bone.getWorldPosition(new T.Vector3());
  const from=child.getWorldPosition(new T.Vector3()).sub(origin).normalize();
  const to=target.clone().sub(origin).normalize();
  const rotation=new T.Quaternion().setFromUnitVectors(from,to);
  const world=bone.getWorldQuaternion(new T.Quaternion()).premultiply(rotation);
  const parent=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
  bone.quaternion.copy(parent.multiply(world));bone.updateWorldMatrix(false,true);
}

function solveArm(upper,elbow,wrist,target,pole){
  const a=upper.getWorldPosition(new T.Vector3()),b=elbow.getWorldPosition(new T.Vector3()),c=wrist.getWorldPosition(new T.Vector3());
  const l1=a.distanceTo(b),l2=b.distanceTo(c),d=T.MathUtils.clamp(a.distanceTo(target),Math.abs(l1-l2)+1e-5,l1+l2-1e-5);
  const direction=target.clone().sub(a).normalize();
  const side=pole.clone().sub(a);side.addScaledVector(direction,-side.dot(direction)).normalize();
  const cos=T.MathUtils.clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1);
  const bend=a.clone().addScaledVector(direction,l1*cos).addScaledVector(side,l1*Math.sqrt(1-cos*cos));
  aim(upper,elbow,bend);aim(elbow,wrist,a.clone().addScaledVector(direction,d));
}

export function poseTachyon(root){
  const find=prefix=>{let result;root.traverse(n=>{if(n.isBone&&n.name.startsWith(prefix)&&!n.name.includes('Handle'))result??=n;});return result;};
  const frame=root.getObjectByName('Object_3');
  const right=[find('Arm_R_'),find('Elbow_R_'),find('Wrist_R_')];
  const left=[find('Arm_L_'),find('Elbow_L_'),find('Wrist_L_')];
  if(!frame||[...right,...left].some(n=>!n))return null;
  root.updateWorldMatrix(true,true);
  const p=(x,y,z)=>frame.localToWorld(new T.Vector3(x,y,z));
  // This rig's +X is anatomical left, +Z faces forwards. Preserve bone lengths.
  solveArm(...right,p(-.55,2.75,1.75),p(-2.1,1.0,1.0));
  solveArm(...left,p(-.35,1.45,.95),p(1.4,.6,.9));
  const ri=find('Index_01_R'),li=find('Index_01_L');
  if(ri)aim(right[2],ri,p(-.45,3.5,1.9));
  if(li)aim(left[2],li,p(-1.1,1.5,1.05));
  const animated=['Chest_','Head_','Sp_He_Ear0_L','Sp_He_Ear0_R','Tail_Ctrl_'].map(find).filter(Boolean).map(bone=>({bone,rotation:bone.quaternion.clone(),scale:bone.scale.clone()}));
  return {update(time){
    for(const {bone,rotation,scale} of animated){bone.quaternion.copy(rotation);bone.scale.copy(scale);
      if(bone.name.startsWith('Chest_')){bone.scale.y*=1+Math.sin(time*1.65)*.009;bone.rotateX(Math.sin(time*1.65)*.008);}
      else if(bone.name.startsWith('Head_'))bone.rotateZ(Math.sin(time*.73)*.012);
      else bone.rotateZ(Math.sin(time*1.4)*.018);
    }
  }};
}
