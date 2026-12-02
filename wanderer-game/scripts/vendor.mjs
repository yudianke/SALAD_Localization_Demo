import {copyFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
for(const [src,dst] of [['build/three.module.js','three.module.js'],['build/three.core.js','three.core.js'],['examples/jsm/loaders/GLTFLoader.js','addons/loaders/GLTFLoader.js'],['examples/jsm/utils/BufferGeometryUtils.js','addons/utils/BufferGeometryUtils.js'],['LICENSE','LICENSE.three']]){
  const target=root+'dist/vendor/'+dst;await mkdir(target.slice(0,target.lastIndexOf('/')),{recursive:true});await copyFile(root+'node_modules/three/'+src,target);
}
console.log('Vendored Three.js for offline use.');
