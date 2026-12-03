# GitHub Pages 部署

开发源目录是 `wanderer-game/dist`；工作流运行 `npm run build` 后发布 `wanderer-game/.release`。内容包含 HTML、JavaScript、Three.js、角色、声音和实验快照，适合静态托管；原项目的 Streamlit / Python 实时模型服务不在本次部署范围。

## 首次启用

1. 打开仓库 **Settings → Pages**：https://github.com/yudianke/SALAD_Localization_Demo/settings/pages 。
2. 在 **Build and deployment → Source** 选择 **GitHub Actions**。
3. 打开 **Actions → Deploy Wanderer to GitHub Pages → Run workflow**，选择 `main` 运行。
4. 等待 `test-and-package` 与 `deploy` 都变绿，从部署任务或 Settings → Pages 中打开网址。

本仓库默认网址为 https://yudianke.github.io/SALAD_Localization_Demo/ 。仅在 Pages 开通且部署成功后可访问。

私有仓库使用 Pages 需要相应的 GitHub 付费 / 学生权益计划。若设置页提示升级，可以保留私有开发仓库，另建只存放游戏发布文件的公开仓库；不要为了上线游戏直接公开整个研究仓库及历史。

## 以后如何更新

在仓库根目录执行（提交前检查变更内容）：

```powershell
git status
git add -- wanderer-game
git commit -m "Update Wanderer game"
git pull --no-rebase origin main
git push origin main
```

推送涉及游戏或部署工作流的改动到 `main` 后，GitHub Actions 会自动安装测试依赖、运行游戏测试、生成带统一版本地址的 `.release`，再发布该目录。测试失败时不会部署。只修改 Python / Streamlit 文件不会触发游戏发布。浏览器页面无需 Node.js、Python 或模型权重。

PR 运行测试，但不会部署。手动重发可在 Actions 中运行同一个 workflow。

## 发布后检查

- 首页显示角色、公路与声音提示，声音默认关闭；手动开启后可听到菜单音乐。
- 点击开始进入标题转场，三次拍照、教学、选图和返程均可完成。
- 控制台没有 404；尤其检查 GLB、MP3、Three.js 模块和实验快照。
- 用新标签页检查最新发布。GitHub Pages 的 HTML 可能缓存 10 分钟，已经打开的游戏不会自动替换运行中的脚本；发布后分享 `?v=<版本号>` 的入口可请求新的 HTML。版本号见构建日志或 `build.json`。
- `.release/index.html` 对全部游戏模块（包括嵌套依赖和 Three.js）及样式附加统一内容版本，避免只刷新入口却复用旧翻译或教学脚本。页面的 `game-build` 元数据记录同一版本。
- 本地仍直接运行 `dist`，无需构建。验证发布包可先 `npm run build`，再 `npm run preview`（默认 4173）。构建不会覆盖现有 `.release`；需要重复预览时，可用 `node scripts/build-release.mjs .release-review2` 生成新目录，再用 `node scripts/serve.mjs .release-review2` 启动。

参考：[GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
