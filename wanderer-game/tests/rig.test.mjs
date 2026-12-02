import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {poseTachyon} from '../dist/rig.js';

test('bundled Agnes skeleton supports the chin pose and repeatable, non-accumulating breathing',async()=>{
  const bytes=await readFile(new URL('../dist/assets/cast/tachyon.glb',import.meta.url));
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  const joints=new Set(gltf.skins.flatMap(s=>s.joints));
  // Reconstruct the asset's actual hierarchy without loading GPU textures.
  const nodes=gltf.nodes.map((spec,i)=>{
    const node=joints.has(i)?new T.Bone():new T.Object3D();node.name=spec.name||'';
    if(spec.translation)node.position.fromArray(spec.translation);
    if(spec.rotation)node.quaternion.fromArray(spec.rotation);
    if(spec.scale)node.scale.fromArray(spec.scale);
    if(spec.matrix)new T.Matrix4().fromArray(spec.matrix).decompose(node.position,node.quaternion,node.scale);
    return node;
  });
  gltf.nodes.forEach((spec,i)=>(spec.children||[]).forEach(j=>nodes[i].add(nodes[j])));
  const root=new T.Group();gltf.scenes[gltf.scene||0].nodes.forEach(i=>root.add(nodes[i]));root.updateMatrixWorld(true);
  const find=prefix=>nodes.find(n=>n.name.startsWith(prefix)&&!n.name.includes('Handle'));
  const arm=[find('Arm_R_'),find('Elbow_R_'),find('Wrist_R_')];
  const point=n=>n.getWorldPosition(new T.Vector3());
  const lengths=[point(arm[0]).distanceTo(point(arm[1])),point(arm[1]).distanceTo(point(arm[2]))];
  const rig=poseTachyon(root);assert.ok(rig);
  assert.ok(Math.abs(point(arm[0]).distanceTo(point(arm[1]))-lengths[0])<1e-7);
  assert.ok(Math.abs(point(arm[1]).distanceTo(point(arm[2]))-lengths[1])<1e-7);
  const wrist=root.getObjectByName('Object_3').worldToLocal(point(arm[2]));assert.ok(wrist.distanceTo(new T.Vector3(-.55,2.75,1.75))<.01);
  const chest=find('Chest_'),head=find('Head_');rig.update(0);const rest=chest.scale.y,rotation=head.quaternion.clone();
  rig.update(1);assert.notEqual(chest.scale.y,rest);assert.ok(rotation.angleTo(head.quaternion)>0);
  const breathing=chest.scale.y;for(let i=0;i<1000;i++)rig.update(1);assert.equal(chest.scale.y,breathing);
  rig.update(0);assert.equal(chest.scale.y,rest);assert.ok(rotation.angleTo(head.quaternion)<1e-7);
});
