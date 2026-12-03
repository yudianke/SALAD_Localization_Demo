import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {DialogueCursor,adaptiveDecision,lines,roles,route} from '../dist/story.js';
import {coverage} from '../dist/evidence.js';

test('click reveals the current line before advancing; final line completes',()=>{
  const cursor=new DialogueCursor([['RYAN','Hello','你好'],['SYSTEM','Bye','再见']]);
  cursor.tick(2);assert.equal(cursor.visible,2);assert.equal(cursor.advance(),'reveal');assert.equal(cursor.index,0);assert.equal(cursor.complete,true);
  assert.equal(cursor.advance(),'next');assert.equal(cursor.visible,0);assert.equal(cursor.advance(),'reveal');assert.equal(cursor.advance(),'done');assert.equal(cursor.current,undefined);
});
test('adaptive stopping respects unseen-score bounds and strict ties',()=>{
  assert.equal(adaptiveDecision({leader:.905,unseen:[.16,.21,.28,.32]}).stop,true);
  assert.equal(adaptiveDecision({leader:.8,unseen:[0]}).stop,false);
  assert.equal(adaptiveDecision({leader:1,unseen:[0]}).stop,false);
  assert.equal(adaptiveDecision({leader:.2,unseen:[]}).stop,true);
});
test('coverage uses occupied cells and only inliers, including image boundaries',()=>{
  assert.equal(coverage([[0,0],[1,1],[400,400],[200,200]],[true,true,true,false],[400,400]),2/16);
});
test('all dialogue speakers are known and narrative ends at home',()=>{
  for(const items of Object.values(lines))for(const [speaker,en,zh] of items){assert.ok(Object.hasOwn(roles,speaker));assert.ok(en.length);assert.ok(zh.length);}
  assert.ok(route.indexOf('geometry')>route.indexOf('salad'));assert.ok(route.indexOf('home')>route.indexOf('budget'));assert.equal(route.at(-1),'ending');
});
test('recorded evidence has valid images, full point pairs, and consistent metrics',async()=>{
  const data=JSON.parse(await readFile(new URL('../dist/assets/evidence/cases.json',import.meta.url)));
  assert.equal(data.queryCount,80);assert.equal(data.cases.length,4);
  for(const query of data.cases){await access(new URL('../dist/'+query.image,import.meta.url));for(const candidates of Object.values(query.methods))for(const c of candidates){
    await access(new URL('../dist/'+c.image,import.meta.url));const g=c.geometry;assert.equal(g.query_xy.length,g.database_xy.length);assert.equal(g.inlier_mask.length,g.query_xy.length);assert.equal(g.inlier_mask.filter(Boolean).length,g.inlier_count);assert.equal(g.query_xy.length,g.total_matches);
  }}
  for(const v of Object.values(data.metrics)){const correct=Math.round(v.accuracy*v.queries);assert.equal(correct+v.false_accepts+v.rejections,v.queries);assert.ok(Math.abs(correct/(v.queries-v.rejections)-v.accepted_match_precision)<1e-10);}
  assert.equal(data.metrics.salad_avgr.false_accepts,2);
});
