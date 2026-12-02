import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGameServer} from '../scripts/serve.mjs';

test('local media supports full loads, HEAD, seeking, suffix ranges and invalid ranges',async()=>{
  const server=createGameServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/assets/audio/laugh.mp3`;
  try{
    const full=await fetch(url);assert.equal(full.status,200);assert.equal(full.headers.get('accept-ranges'),'bytes');
    const bytes=Buffer.from(await full.arrayBuffer());assert.equal(Number(full.headers.get('content-length')),bytes.length);
    const head=await fetch(url,{method:'HEAD'});assert.equal(Number(head.headers.get('content-length')),bytes.length);assert.equal((await head.arrayBuffer()).byteLength,0);
    for(const [range,start,end] of [['bytes=0-31',0,31],['bytes=32-',32,bytes.length-1],['bytes=-16',bytes.length-16,bytes.length-1]]){
      const part=await fetch(url,{headers:{Range:range}});assert.equal(part.status,206);assert.equal(part.headers.get('content-range'),`bytes ${start}-${end}/${bytes.length}`);assert.deepEqual(Buffer.from(await part.arrayBuffer()),bytes.subarray(start,end+1));
    }
    for(const range of ['bytes=99999999-','bytes=20-10','bytes=-0','bytes=-','bytes=0-1,3-4']){const response=await fetch(url,{headers:{Range:range}});assert.equal(response.status,416);await response.arrayBuffer();}
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
