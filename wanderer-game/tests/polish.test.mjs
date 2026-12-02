import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Vector3} from 'three';
import {SnowCover} from '../dist/snow.js';
import {farewellShot} from '../dist/cinematics.js';

test('snow accumulates on roofs and trees and resets completely for replay or another lesson',()=>{
  const snow=new SnowCover(new Group(),[{x:0,y:7.4,z:-2,width:12.75,depth:8.15}],[[12,7.5,0]]);
  assert.equal(snow.group.visible,false);
  let previous=0,thickness=0;
  for(const amount of [.2,.4,.6,.8,1]){
    snow.update(amount);
    assert.ok(snow.layers[0].mesh.material.opacity>=previous);
    assert.ok(snow.layers[0].mesh.scale.y>=thickness);
    previous=snow.layers[0].mesh.material.opacity;thickness=snow.layers[0].mesh.scale.y;
  }
  assert.equal(snow.layers[1].mesh.material.opacity,1);assert.ok(thickness>.4);
  assert.equal(snow.layers[0].mesh.position.y,7.4,'snow grows above its supporting roof');
  snow.update(0);assert.equal(snow.group.visible,false);assert.ok(snow.layers.every(l=>!l.mesh.visible&&l.mesh.material.opacity===0));
});

test('farewell reverse shot excludes Agnes and returns to precisely the same empty composition',()=>{
  for(const aspect of [1280/720,390/844,833/1021]){
    assert.deepEqual(farewellShot('agnes',4,aspect),farewellShot('empty',4,aspect));
    const shot=farewellShot('ryan',4,aspect),camera=new PerspectiveCamera(shot.fov,aspect,.1,650);
    camera.position.set(...shot.position);camera.lookAt(...shot.target);camera.updateMatrixWorld();
    for(const x of [-2.7,-.3])for(const y of [0,4.6])for(const z of [-7.7,-6.3]){
      const p=new Vector3(x,y,z).project(camera);assert.ok(Math.abs(p.x)>1||Math.abs(p.y)>1||p.z>1||p.z< -1,'Agnes must stay offscreen during thanks');
    }
  }
});
