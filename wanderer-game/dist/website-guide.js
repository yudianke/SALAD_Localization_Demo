import {t} from './i18n.js';
export function websiteGuide(){
  return String.raw`<div class="modal-head"><div><div class="eyebrow">${t("FROM THE STORY TO THE EVIDENCE")}</div><h2>${t("体验完整实验网站")}</h2></div><button class="modal-close">${t("返回游戏")}</button></div>
  <div class="modal-copy"><p>${t("在真实街景里挑战地点识别，查看 SALAD / NetVLAD 实验结果与几何证据。完整网站在你自己的电脑上运行。")}</p>
  <h3>${t("第一次使用")}</h3><p>${t("从项目仓库下载代码，按 README 安装环境。挑战与保存结果不执行模型推理；实时定位和地图建库还需要 NVIDIA CUDA 显卡、模型权重及索引。")}</p>
  <p><a href="https://github.com/yudianke/SALAD_Localization_Demo#quick-start" target="_blank" rel="noopener noreferrer">${t("打开安装与数据准备说明 ↗")}</a></p>
  <h3>${t("环境已准备好")}</h3><p>${t("在仓库根目录打开 PowerShell，运行：")}</p><pre style="overflow:auto;padding:16px;background:#08121d;color:#eee9c5"><code>.\Start-Website.ps1</code></pre>
  <p>${t("脚本检查环境后启动网站，并自动打开浏览器。保持启动终端运行；按 Ctrl+C 停止服务。")}</p>
  <h3>${t("网站已经启动？")}</h3><p><a class="primary" style="display:inline-block;text-decoration:none;color:#131b26" href="http://127.0.0.1:8501/" target="_blank" rel="noopener noreferrer">${t("打开本地网站 ↗")}</a></p>
  <p>${t("此按钮连接你当前电脑的 8501 端口。未启动服务时会连接失败；使用自定义端口时，请打开启动终端显示的地址。")}</p>
  <p>${t("暂时不安装也可以：返回游戏，选择「查看真实实验」，浏览随游戏提供的实验快照。")}</p></div>`;
}
