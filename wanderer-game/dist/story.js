// Dialogue and story order are independent from rendering and the experiment.
export const lines={
  departure:[
    ['RYAN','Beautiful streets. Clear skies.','崭新的街道，万里无云。今天真是美好的一天。'],
    ['RYAN','A fresh start. Just me and the road.','全新的开始。一辆车，一条路，一个我。'],
    ['RYAN','Absolutely no reason to remember the way back.','完全没有必要记住回家的路。'],
    ['SYSTEM','Take some photos of these beautiful buildings along the way. Something to remember this wonderful day by.','沿途按快门给这些美丽的建筑拍些照片。为这美好的一天做做纪念']
  ],
  diner:[['RYAN','A giant donut. Subtle architecture.','巨大的甜甜圈。很含蓄的建筑设计。']],
  tower:[['RYAN','Water tower. Definitely unforgettable.','水塔。绝对不可能忘。']],
  gas:[['RYAN','Last Stop. A reassuring name.','“最后一站”。这名字让人很安心。'],['RYAN',"I'll be home before dark.",'天黑之前，我肯定能到家。']],
  lost:[['RYAN',"I lost.",'我迷路了。'],['RYAN','Same city. Completely different face.','还是这座城，但夜里完全变了样。'],['RYAN',"Good thing I took some photos. And I've still got trusty NetVLAD.",'幸好我拍了些照片，还有可靠的 NetVLAD。'],['RYAN',"It turns a view into a visual fingerprint, then searches my photos for a match. That's how it recognises places.",'它把眼前的景象变成“视觉指纹”，再去相册里找相似的照片。这就叫视觉地点识别。'],['RYAN','Old. Reliable.','老旧，但耐用。'],['RYAN','Probably.','……大概吧。']],
  wrong:[['RYAN',"Oh, I shouldn't have trusted it so much.",'噢，我不该这么相信它。'],['RYAN','Same water tower. Wrong neighbourhood.','差不多的水塔。完全不对的街区。'],['SYSTEM','Similar appearance does not prove the same place.','剧情示例：相似水塔旁是黄色售货亭，而不是刚才的红砖修理铺。']],
  laugh:[['SYSTEM','A laugh in the dark…','黑暗中传来一阵笑声……']],
  encounterFirst:[['TACHYON','You trusted the nearest neighbour.','你相信了最近邻。']],
  reaction:[['RYAN','Were you standing there the whole time?!','你一直站在那里吗？！']],
  arrival:[['TACHYON','Without checking the neighbourhood.','但没检查它到底在哪个街区。'],['TACHYON','Same street, different appearance. Different street, similar appearance.','同一个地点，外观会变。不同的地点，也可能长得很像。'],['TACHYON',"NetVLAD isn't broken. This is a difficult match.",'不是 NetVLAD 坏了，而是这个匹配很难。'],['TACHYON','Try DINOv2-SALAD. A different way to remember a place.','试试 DINOv2-SALAD。换一种方式记住一个地方。']],
  retry:[['TACHYON',"Now, let's try again.",'现在，再试一次。']],
  verify:[['RYAN','Great. We are going.','很好。出发。'],['TACHYON',"You're confident. That's different from being correct.",'有信心，和判断正确，是两回事。'],['TACHYON','Find the details. Match them. See if they agree.','找到细节，建立对应，再检查这些对应是否支持一致的几何关系。']],
  avgr:[['RYAN','So we check every photo? Every time?','所以每一次，都要把所有候选查一遍？'],['TACHYON','Or we spend our effort where it matters.','也可以把计算花在值得检查的地方。'],['TACHYON','Visual evidence. Geometric support. Spatial coverage.','综合视觉相似度、几何支持和匹配点的空间分布。'],['TACHYON','If no remaining candidate can beat this one, we stop.','当剩余候选的最高可能分数也无法超过当前答案，就提前停止。']],
  home:[['RYAN','Home. Same door. Same questionable parking.','到家了。同一扇门，同样随性的停车方式。'],['RYAN','Hey. Thanks for—','嘿，谢谢你——']],
  vanish:[['RYAN','Weird lady.','奇怪的女人。'],['SYSTEM','LOCALIZATION SUCCESSFUL.','地点识别成功。'],['SYSTEM','LADY LOCALIZATION FAILED.','神秘女士定位失败。']]
};
export const roles={RYAN:'DRIVER · LITERALLY LOST',TACHYON:'AGNES TACHYON · UNEXPECTED RESEARCHER',SYSTEM:'ONBOARD SYSTEM'};
export const route=['opening','departure','diner','tower','gas','carefree','lost','netvlad','wrong','arrival','teaching','retry','salad','verify','geometry','avgr','budget','home','vanish','ending'];
export class DialogueCursor {
  constructor(items,language='en'){this.items=items;this.language=language;this.index=0;this.visible=0;}
  get current(){return this.items[this.index];}
  get text(){return this.current?.[this.language==='zh'?2:1]??'';}
  get complete(){return this.visible>=this.text.length;}
  tick(n=1){if(this.current)this.visible=Math.min(this.text.length,this.visible+n);}
  advance(){if(!this.current)return 'done';if(!this.complete){this.visible=this.text.length;return 'reveal';}this.index++;this.visible=0;return this.current?'next':'done';}
}
export function chooseStoryCandidate(mode,id){return {correct:id==='tower',model:mode,scripted:true};}
export function adaptiveDecision({leader,unseen,weights=[.55,.25,.1,.1],temperature=.1}){
  const bound=Math.max(...unseen.map(gap=>weights[0]*Math.exp(-gap/temperature)+weights.slice(1).reduce((a,b)=>a+b,0)));
  return {bound:Number.isFinite(bound)?bound:0,stop:unseen.length===0||leader>bound};
}
