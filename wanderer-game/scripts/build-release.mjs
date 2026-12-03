import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const gameRoot=fileURLToPath(new URL('../',import.meta.url));

async function codeFiles(root,directory=''){
  const result=[];
  for(const entry of await readdir(join(root,directory),{withFileTypes:true})){
    const name=directory?`${directory}/${entry.name}`:entry.name;
    if(entry.isDirectory())result.push(...await codeFiles(root,name));
    else if(/\.(?:js|css|html)$/.test(name))result.push(name);
  }
  return result.sort();
}

// Import maps resolve relative module specifiers too. Version the entire graph:
// changing only main.js's URL would still reuse cached i18n/decision/teaching modules.
export async function buildRelease({source=join(gameRoot,'dist'),destination=join(gameRoot,'.release')}={}){
  source=resolve(source);destination=resolve(destination);
  const inside=relative(source,destination);
  if(!inside||(!isAbsolute(inside)&&!inside.startsWith(`..${sep}`)&&inside!=='..'))throw new Error('Release output must be outside the source directory');
  const files=await codeFiles(source),hash=createHash('sha256');
  hash.update('wanderer-release-v1\0');
  for(const file of files){hash.update(file+'\0');hash.update((await readFile(join(source,file),'utf8')).replace(/\r\n/g,'\n'));hash.update('\0');}
  const version=hash.digest('hex').slice(0,12),versioned=path=>`${path}?v=${version}`;
  let html=await readFile(join(source,'index.html'),'utf8');
  const tag=/<script type="importmap">([\s\S]*?)<\/script>/;
  const match=html.match(tag);
  if(!match)throw new Error('Missing game import map');
  const map=JSON.parse(match[1]);
  for(const [key,value] of Object.entries(map.imports))if(value.endsWith('.js'))map.imports[key]=versioned(value);
  for(const file of files.filter(name=>name.endsWith('.js'))){
    map.imports[`./${file}`]=versioned(`./${file}`);
    if(file.startsWith('vendor/addons/'))map.imports[`three/addons/${file.slice('vendor/addons/'.length)}`]=versioned(`./${file}`);
  }
  html=html.replace(tag,()=>`<script type="importmap">${JSON.stringify(map)}</script>`)
    .replace('src="./main.js"',`src="${versioned('./main.js')}"`)
    .replace('href="./style.css"',`href="${versioned('./style.css')}"`)
    .replace('</head>',`  <meta name="game-build" content="${version}">\n</head>`);
  // Never clear an existing folder: CI starts clean, and local previews use a new output path.
  await mkdir(destination);
  await cp(source,destination,{recursive:true});
  await writeFile(join(destination,'index.html'),html);
  await writeFile(join(destination,'build.json'),JSON.stringify({version},null,2)+'\n');
  return {version,destination,modules:files.filter(name=>name.endsWith('.js')).length};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const release=await buildRelease(process.argv[2]?{destination:process.argv[2]}:{});
  console.log(JSON.stringify(release));
}
