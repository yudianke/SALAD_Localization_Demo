# Wanderer Lost Street · Director’s Cut 03

独立于 Streamlit 的全屏 Three.js 互动公路短剧。启动不需要 Python、CUDA、在线 CDN 或 npm 安装；本地包含 Three.js、角色、音频与小型实验快照。

## 启动

安装 Node.js 后，在 PowerShell 执行：

```powershell
Set-Location -LiteralPath 'E:\Project_git\SALAD_Localization_Demo\SALAD_Localization_Demo\wanderer-game'
.\Start-Game.ps1
```

打开 http://127.0.0.1:4174 。终端保持运行，Ctrl+C 停止。若 PowerShell 阻止脚本，可直接运行：

```powershell
$env:PORT='4174'
node scripts/serve.mjs
```

npm start 默认使用 4173。不要双击 HTML 使用 file:// 打开。更新服务器脚本后应重启服务，再刷新页面。

GitHub Pages 的首次开通、自动发布与更新步骤见 [DEPLOYMENT.md](DEPLOYMENT.md)。部署工作流将 `dist` 打包为带统一脚本版本的 `.release` 再发布，游戏在访客浏览器中运行。已打开的旧游戏需重新打开新入口才能运行新代码。

## 项目网站与游戏

在线游戏：https://yudianke.github.io/SALAD_Localization_Demo/ 。完整实验网站在仓库根目录运行 `./Start-Website.ps1`，默认打开 http://127.0.0.1:8501/ 。首次安装见 [根目录 README](../README.md#quick-start)。

网站首页可打开游戏；游戏结尾的「体验完整实验网站」说明首次安装、启动命令和 GPU 条件，并提供「打开本地网站」按钮。「查看真实实验」仍可在不启动 Python 网站时浏览保存快照。

## 当前功能

- 连续前进的夜间菜单公路：仅远处路块回收，车与相机不会周期性跳回起点。
- 菜单五种电影机位；主线新增侧跟、前方低机位、街角固定、俯视追踪、慢拉远；对白正反打与缓慢移动。
- 点击开始 → 缓慢黑场 → 标题与简短地点识别介绍亮起（约 6.7 秒含淡入白天）→ 白天显现。开场只保留模型介绍；“用照片，找回家的路”移到夜间场景提示，第二章标题改为“天黑了，还能认出同一条街吗？”，展示 4.6 秒。Ryan 首次提到 NetVLAD 时明确以模型名称解释“视觉指纹 + 相册检索”，不再显示驾驶者小标签。第三张照片后固定机位目送车远去，旁白交代还拍了更多照片，再进入夜间迷路。
- 六张候选包含两个相似水塔：正确照片角度不同，红砖修理铺和黄色售货亭提供环境线索。模型排名展示后，Rank 1 候选使用绿色边框；玩家选择保持黄色标记。
- Final Decision：查看导航按钮位于左侧，与下一页右侧的“相信自己”错位。鼠标从翻页点击点至少移动 48px 后才允许靠近触发，避免翻页抖动立即启动。以醒目的左右按钮选择相信导航 / 相信自己，并分别标出两者的照片。选对水塔后，自己的按钮在全屏连续躲避鼠标，越近跑得越快；追逐开始 6 秒后原按钮自动归位，不另设召回按钮。点击相信自己时两个原按钮瞬间左右换位，显示导航接管提示；所有分支均按剧情执行 NetVLAD 的错误候选，结果保留 2.3 秒。
- Agnes 四段动态教学：总标题为“NetVLAD 面临挑战的场景 / Scenes that challenge NetVLAD”（按所选语言显示），覆盖公交遮挡、昼夜、春冬、重复广告；实时场景、变化前参考图、结构线索、同步字幕、重播和回看。春冬变化中屋顶、窗台与树冠会逐渐积雪。
- 教学结束先切回 Agnes：“Now, let’s try again.”，再淡入 SALAD 选图。结尾致谢切到 Ryan 近景，再切回相同的空画面揭示 Agnes 消失，全程不使用黑场。
- 返程仅在进入归途时淡出一次，随后实际驶过甜甜圈店并回到家门前，途中不再插入黑屏。认出甜甜圈店时给店铺与屋顶招牌 3.6 秒特写，轻微推近后自动继续行驶，无需点击。
- 原创 64px 砖墙、灰泥与沥青纹理、粗糙材质、低分辨率招牌；从甜甜圈店和教学街角样板扩展到城市，文字 UI 保持清晰。
- 低层街区、店面招牌、雨棚、消防梯、屋顶设施、路口、行道树与轻微闪烁的路灯。
- 白天离家、三次拍照、分段淡出 / 抵达转场、夜间迷路、NetVLAD 失败示例、Agnes 出场、SALAD 候选与几何教学、AVGR 示例、返家、消失结尾。
- Ryan Car 与 Agnes 原 GLB 自动加载；Agnes 使用骨骼托腮姿势、胸部呼吸、头部与耳朵轻微动作。
- 自由拍照允许有限的水平、垂直和缩放调整；相册保存实际取景，教学另用固定视图，保证参考照片与示意匹配点一致。
- 真实实验终端：四个保存案例、两种检索器、Top-3 候选、完整几何证据、覆盖网格与六系统测试表。
- 独立英文 / 中文模式：默认英文，主菜单「中文 / English」一键切换，当前会话保留选择，刷新恢复英文。对白按所选语言逐字显示；拍照、教学、选择题、结尾、实验终端与本地网站说明同步切换。保留模型、作品和街景店招的专有名称。
- 顶栏仅保留 W / LS、声音与暂停，移除 INTERACTIVE ROAD STORY 和 STORY SIMULATION。教学页仍说明示意与真实记录的区别。
- 暂停、后台自动暂停、静音、重玩与会话内模型 / 菜单音乐替换。
- Agnes 英文 AI 配音：27 段（11 段剧情、16 段教学），中文模式继续使用中文字幕。配音独立于音乐和音效；暂停后从原位置恢复，推进对白、重播教学和返回菜单会停止旧语音。

## 操作

| 场景 | 操作 |
| --- | --- |
| 对白 | 点击 / Space / Enter：先补全，再推进 |
| 拍照 | 拖动取景框或方向键；滚轮 / ± 缩放；R 重置；快门 / Space 拍照 |
| Final Decision | 靠近按钮开始全屏追逐，6 秒后自动归位并可点击；键盘 / 触屏 / 减少动态效果使用静止等待，同样 6 秒后解锁 |
| 动态教学 | 英文模式按实际配音播放进度驱动三段动画，随后定格讲解原理（完整听完每幕约 26–31 秒）；进入原理讲解后可点击下一幕跳过剩余语音。中文模式仍为约 9 秒。支持重播、上一幕及隐藏线索 |
| 全局 | ESC 暂停；M 静音；暂停菜单打开真实实验和素材说明 |

声音默认关闭。首页提示点击右上角声音按钮开启菜单音乐与游戏音效；开启后提示隐藏，关闭后重新出现。点击开始游戏会保留当前声音设置，也可使用 M 切换。

英文对白首次点击只补全文字，语音继续；再次点击或空格推进时立即停止旧语音。教学即使静音也沿相同时间线播放；中途开启声音会接着当前讲解播放。语音加载失败或停滞时会提示并回退到字幕计时，避免卡住流程。

团队提供的英文源文件采用倒序编号：`27.mp3` 是 “You trusted the nearest neighbour.”，`01.Audio 2.mp3` 是最后一句。游戏资源已转换为正序 `dist/assets/audio/agnes/en/agnes_01.mp3` 至 `agnes_27.mp3`；`dist/voice-manifest.js` 记录逐句对应、实测时长、源文件名及 SHA-256。英文 / 中文录音清单见 `voice-scripts/`。目前仅接入英文录音，已有笑声保留。

## 音效时序

1. 菜单：Nightcall 去前奏版本与引擎。
2. 白天：点火、引擎、操作音效，无背景音乐。拍照使用 flash-camera.mp3，替代合成快门声。
3. “I’m lost” 至 Agnes 到来前：Lost Theme。
4. 笑声出现：Lost Theme 戛然而止，镜头仍看 Ryan，Agnes 模型隐藏；等笑声结束且玩家推进后，相机从当前位置突然转向 Agnes，人物才出现。第一句“你相信了最近邻”无配乐，仅低音量引擎环境声。
5. 切回 Ryan：警报与头顶感叹号同时出现。
6. 下一次对白点击立即停止警报并隐藏感叹号，包括仅补全当前文字的那次点击。

暂停冻结音效与剧情，继续从原位置播放。音效读取 / 播放失败会提示并解除等待，防止卡死。服务器支持 Content-Length、HEAD 与 HTTP Range，保证预加载音频的跳转及重播。

## 素材

本地素材由用户的 sucai 提供，原文件未修改；游戏副本位于 dist/assets/cast 和 dist/assets/audio。AAC/M4A 转为 MP3 以统一播放，未下载新素材或发布外网。

| 游戏文件 | 用户提供的源文件 |
| --- | --- |
| cast/ryan.glb | ryan_car.glb |
| cast/tachyon.glb | agnes_tachyon_chibi.glb |
| cast/alert.jpg | metal_gear_exclamation mark.jpg |
| audio/nightcall.mp3 | Kavinsky_-_Nightcall_crop_out_intro(mp3.pm).m4a |
| audio/lost.mp3 | lost Theme.mp3 |
| audio/laugh.mp3 | agnes_laugh (31).m4a |
| audio/alert.mp3 | MGS_Alert_Encounter.mp3 |
| audio/engine.mp3 | freesound_community-driving-in-a-car-6227.mp3 |
| audio/ignition.mp3 | soumages-car-engine-start-335601.mp3 |
| audio/flash-camera.mp3 | flash-camera.mp3 |

用户指定模型：[Ryan Car / valvetin](https://sketchfab.com/3d-models/ryan-car-ea14e32e28664b5896817136b83de2ca)、[Agnes Tachyon Chibi](https://sketchfab.com/3d-models/agnes-tachyon-chibi-091bbe252eed4a97bb00fe7871ce6451)。音乐：Kavinsky — Nightcall；其他音频使用用户提供的文件标识。素材信息也显示在游戏内制作说明中。

暂停 → 模型 / 音乐可临时导入自包含 GLB 或音频，刷新后恢复默认素材。默认 Ryan 模型原本面向 +Z，挂载时翻转到游戏行驶方向；Agnes 姿势适配当前模型的骨骼，不保证其他 GLB 也具有同样骨骼。Draco/KTX 压缩扩展未配置。

## 教学模拟与真实记录

游戏明确标记 **STORY SIMULATION**。剧情分数为手工教学设置，浏览器不运行 SALAD 或 NetVLAD。几何连线由场景点投影构造并加入示意外点，不是 SuperPoint / LightGlue / RANSAC 的实时输出，也不估计可导航的度量位姿。AVGR 上界案例使用独立的假定候选。

开场术语参考 [SALAD 官方项目](https://github.com/serizba/salad) 与 [NetVLAD 原始项目](https://www.di.ens.fr/willow/research/netvlad/)。DINOv2 是特征骨干，SALAD 是聚合器，组合用于地点检索；NetVLAD 是经典可学习聚合方法。

四段动态教学解释挑战与 DINOv2-SALAD 的潜在优势，不表示在这些生成场景中实测胜过 NetVLAD。Final Decision 的改选是剧情笑点。夜间参考照片提高曝光保留周边建筑线索，几何与夜间颜色保持一致。

**RECORDED EXPERIMENT** 使用原仓库 UQ St Lucia 的真实实验快照，保留原始余弦分数、全部匹配点、内点掩码和指标。图形最多抽样约 160 对，指标使用完整证据。该数据是两次行驶，不能把游戏夜景当作真实日夜评测；耗时来自原实验机器。

更新快照：python -B scripts/export_evidence.py。脚本只读原实验，不覆盖报告，快照不含本地路径、模型权重或 GPS 坐标。

## 修改入口与验证

| 文件 | 用途 |
| --- | --- |
| dist/story.js | 中英对白、教学上界逻辑 |
| dist/world.js | 城市、光照、角色挂载、相机、照片 |
| dist/cinematics.js | 既有电影机位、连续路块、拍照范围 |
| dist/snow.js | 屋顶、窗台和树冠的渐进积雪 |
| dist/retro.js | 原创像素纹理、粗糙材质、UV 比例 |
| dist/retrieval.js / dist/decision.js | 六张候选、错误导航与按钮追逐 |
| dist/lesson-scenes.js / dist/teaching.js | 四段实时场景与讲解界面 |
| dist/rig.js | Agnes 手臂姿势及呼吸 |
| dist/main.js | 剧情、交互、音效触发点和暂停 |
| dist/audio.js | 本地音乐、音效通道、播放生命周期 |
| dist/voice.js / dist/voice-manifest.js | 独立配音通道、媒体时钟驱动的教学、音频映射与时长 |
| dist/style.css | 界面与宽窄屏布局 |
| dist/evidence.js | 保存实验与几何证据绘图 |
| scripts/serve.mjs | 仅监听本机的静态和媒体服务器 |

运行 npm test。41 项测试含六张候选与视角、按钮追逐及输入清理、对白推进、分数上界、覆盖率、真实数据、连续公路、相机初始时刻、照片视角、音效生命周期、配音倒序映射与文件完整性、暂停 / 取消 / 失败回退、教学语音同步、真实角色骨骼、发布版本和 HTTP 媒体读取。HTTP 测试会短暂使用随机本机端口。

Three.js 固定 0.180.0，MIT 许可见 dist/vendor/LICENSE.three。更新依赖时运行 npm install 再执行 npm run vendor。完整试玩记录见 [VALIDATION.md](VALIDATION.md)；已完成项与后续规划见 [ROADMAP.md](ROADMAP.md)。可视化镜头编辑器仍未实施。
