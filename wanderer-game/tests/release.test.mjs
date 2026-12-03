import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {buildRelease} from '../scripts/build-release.mjs';

async function fixture(t){
  const temporary=await mkdtemp(join(tmpdir(),'wanderer-release-')),source=join(temporary,'dist');
  t.after(async()=>{
    const path=resolve(temporary),base=resolve(tmpdir())+sep;
    if(!path.startsWith(base)||!path.slice(base.length).startsWith('wanderer-release-'))throw new Error('Unexpected temporary path');
    await rm(path,{recursive:true,force:true});
  });
  await mkdir(join(source,'vendor/addons/loaders'),{recursive:true});
  await mkdir(join(source,'assets'));
  const html='<html><head><link href="./style.css" rel="stylesheet"><script type="importmap">{"imports":{"three":"./vendor/three.module.js","three/addons/":"./vendor/addons/"}}</script></head><body><script type="module" src="./main.js"></script></body></html>';
  const code={'index.html':html,'main.js':"import {label} from './i18n.js'; import 'three/addons/loaders/GLTFLoader.js';",'i18n.js':"export const label='New English title';",'style.css':'body{color:white}',
    'vendor/three.module.js':"import './three.core.js';",'vendor/three.core.js':'export const version=1;',
    'vendor/addons/loaders/GLTFLoader.js':"import 'three';"};
  for(const [file,text] of Object.entries(code))await writeFile(join(source,file),text);
  const audio=Buffer.from([0,255,20,30]);await writeFile(join(source,'assets/sound.mp3'),audio);
  return {source,temporary,html,audio};
}

test('release versions the entry, stylesheet, relative dependencies and Three.js aliases together',async t=>{
  const f=await fixture(t),destination=join(f.temporary,'release');
  const {version}=await buildRelease({source:f.source,destination});
  const html=await readFile(join(destination,'index.html'),'utf8'),map=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports;
  assert.match(version,/^[a-f0-9]{12}$/);
  assert.ok(html.includes(`src="./main.js?v=${version}"`));assert.ok(html.includes(`href="./style.css?v=${version}"`));
  assert.ok(html.includes(`name="game-build" content="${version}"`));
  for(const name of ['main.js','i18n.js','vendor/three.module.js','vendor/three.core.js','vendor/addons/loaders/GLTFLoader.js'])assert.equal(map[`./${name}`],`./${name}?v=${version}`);
  assert.equal(map.three,`./vendor/three.module.js?v=${version}`);
  assert.equal(map['three/addons/loaders/GLTFLoader.js'],`./vendor/addons/loaders/GLTFLoader.js?v=${version}`);
  assert.equal(await readFile(join(f.source,'index.html'),'utf8'),f.html,'development source stays unchanged');
  assert.deepEqual(await readFile(join(destination,'assets/sound.mp3')),f.audio,'binary media is not rewritten');
  assert.deepEqual(JSON.parse(await readFile(join(destination,'build.json'),'utf8')),{version});
});

test('editing a leaf translation invalidates all module URLs; identical inputs reproduce the same release',async t=>{
  const f=await fixture(t);
  const first=await buildRelease({source:f.source,destination:join(f.temporary,'first')});
  const same=await buildRelease({source:f.source,destination:join(f.temporary,'same')});assert.equal(same.version,first.version);
  await writeFile(join(f.source,'i18n.js'),"export const label='Updated teaching title';");
  const next=await buildRelease({source:f.source,destination:join(f.temporary,'next')});assert.notEqual(next.version,first.version);
  const html=await readFile(join(next.destination,'index.html'),'utf8');
  assert.ok(!html.includes(`?v=${first.version}`));assert.ok(html.includes(`./main.js?v=${next.version}`));
});

test('release output cannot overwrite source or silently reuse an existing package',async t=>{
  const f=await fixture(t),destination=join(f.temporary,'release');
  await assert.rejects(buildRelease({source:f.source,destination:f.source}),/outside/);
  await assert.rejects(buildRelease({source:f.source,destination:join(f.source,'nested')}),/outside/);
  await buildRelease({source:f.source,destination});
  await assert.rejects(buildRelease({source:f.source,destination}),{code:'EEXIST'});
});
