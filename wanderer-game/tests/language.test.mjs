import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {getLanguage,setLanguage,t,messages} from '../dist/i18n.js';
import {DialogueCursor,lines} from '../dist/story.js';
import {LESSONS} from '../dist/lesson-scenes.js';
import {openRetrieval,MEMORY_LABELS,MEMORY_HINTS} from '../dist/retrieval.js';
import {websiteGuide} from '../dist/website-guide.js';

test('a fresh session starts in English; switching is reversible and rejects unsupported locales',()=>{
  assert.equal(getLanguage(),'en');
  assert.equal(t('开始游戏'),'Start game');
  setLanguage('zh');assert.equal(t('开始游戏'),'开始游戏');assert.equal(t('AGNES TACHYON'),'爱丽速子');
  assert.throws(()=>setLanguage('fr'),RangeError);assert.equal(getLanguage(),'zh');
  setLanguage('en');assert.equal(t('开始游戏'),'Start game');
});

test('each dialogue types and reveals only the selected language, even when the line lengths differ',()=>{
  for(const language of ['en','zh'])for(const items of Object.values(lines)){
    const cursor=new DialogueCursor(items,language);
    for(const item of items){
      const text=item[language==='en'?1:2];assert.equal(cursor.text,text);
      cursor.tick(2);assert.equal(cursor.visible,Math.min(2,text.length));
      if(!cursor.complete)assert.equal(cursor.advance(),'reveal');
      assert.equal(cursor.visible,text.length);assert.ok(cursor.complete);cursor.advance();
    }
    assert.equal(cursor.current,undefined);assert.equal(cursor.text,'');
  }
});

test('all lesson phases, candidate labels and rendered translation keys have both languages',async()=>{
  const labels=[...MEMORY_LABELS,...MEMORY_HINTS,...LESSONS.flatMap(l=>[l.title,l.en,l.line,l.evidence,l.button,...l.phases])];
  for(const label of labels)assert.ok(messages[label],`Untranslated data label: ${label}`);
  for(const file of ['main','retrieval','teaching','decision','evidence','audio','website-guide']){
    const source=await readFile(new URL(`../dist/${file}.js`,import.meta.url),'utf8');
    for(const match of source.matchAll(/\bt\((["'])(.*?)\1\)/g))assert.ok(messages[match[2]],`${file}: missing ${match[2]}`);
  }
  for(const [key,value] of Object.entries(messages)){
    assert.ok(value.en.length&&value.zh.length,key);assert.doesNotMatch(value.en,/\p{Script=Han}/u,key);
  }
});

test('retrieval renders one language before and after revealing navigation, including scores and decisions',()=>{
  // Exercise real render/event handlers; no graphics or browser globals are needed for a non-chase choice.
  for(const language of ['en','zh']){
    setLanguage(language);
    const nodes=new Map(),ui={value:'',
      set innerHTML(value){this.value=value;nodes.clear();},get innerHTML(){return this.value;},
      querySelector(selector){if(!nodes.has(selector))nodes.set(selector,{dataset:{},classList:{add(){}}});return nodes.get(selector);},
      querySelectorAll(selector){return selector==='[data-place]'?[0,1,2,3,4,5].map(i=>{const el=this.querySelector(`place-${i}`);el.dataset.place=String(i);return el;}):[];}
    };
    openRetrieval({method:'netvlad',ui,photos:Array(6).fill('photo.jpg'),query:'night.jpg',sound:{click(){}},setActivity(){}});
    assert.ok(ui.value.includes(t('你觉得，我们在哪？')));
    assert.doesNotMatch(ui.value,/class="candidate model-top /,'navigation has not been revealed yet');
    assert.ok(ui.value.includes('navigation-reveal-footer'));
    if(language==='en')assert.doesNotMatch(ui.value,/\p{Script=Han}/u);
    ui.querySelector('place-0').onclick();ui.querySelector('#confirm-choice').onclick();
    assert.ok(ui.value.includes(t('这是哪里来着？')));
    assert.match(ui.value,/class="candidate model-top [^"]*" data-place="3"/,'highlight navigation’s top candidate, not the player’s choice');
    assert.ok(ui.value.includes(t('相信自己的判断')));assert.ok(ui.value.includes('model-top-score'));
    assert.ok(ui.value.includes(t('示意分数 ')));
    if(language==='en')assert.doesNotMatch(ui.value,/\p{Script=Han}/u);
    openRetrieval({method:'salad',ui,photos:Array(6).fill('photo.jpg'),query:'night.jpg',sound:{click(){}},setActivity(){}});
    assert.match(ui.value,/class="candidate model-top [^"]*" data-place="1"/,'SALAD highlights its own top candidate');
  }
  setLanguage('en');
});

test('both local-site guides preserve the runnable command and links, without bilingual copy',()=>{
  for(const language of ['en','zh']){
    setLanguage(language);const html=websiteGuide();
    assert.ok(html.includes(String.raw`.\Start-Website.ps1`));
    assert.ok(html.includes('href="http://127.0.0.1:8501/"'));assert.ok(html.includes('#quick-start'));
    assert.ok(html.includes(t('第一次使用')));
    if(language==='en')assert.doesNotMatch(html,/\p{Script=Han}/u);
    else assert.ok(!html.includes('First visit'));
  }
  setLanguage('en');
});

test('the page starts in English with one dialogue body and neither removed global label',async()=>{
  const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
  assert.ok(html.includes('<html lang="en">'));
  assert.ok(html.includes('id="dialogue-text"'));
  assert.doesNotMatch(html,/INTERACTIVE ROAD STORY|STORY SIMULATION|id="mode-tag"|id="dialogue-en"|id="dialogue-zh"/);
});
