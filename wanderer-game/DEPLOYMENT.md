# GitHub Pages 部署

游戏的发布目录是 `wanderer-game/dist`。这里包含 HTML、JavaScript、Three.js、角色、声音和实验快照，适合静态托管；原项目的 Streamlit / Python 实时模型服务不在本次部署范围。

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

推送涉及游戏或部署工作流的改动到 `main` 后，GitHub Actions 会自动安装测试依赖、运行游戏测试，再发布 `dist`。测试失败时不会部署。只修改 Python / Streamlit 文件不会触发游戏发布。浏览器页面无需 Node.js、Python 或模型权重。

PR 运行测试，但不会部署。手动重发可在 Actions 中运行同一个 workflow。

## 发布后检查

- 首页显示角色、公路与声音提示，声音默认关闭；手动开启后可听到菜单音乐。
- 点击开始进入标题转场，三次拍照、教学、选图和返程均可完成。
- 控制台没有 404；尤其检查 GLB、MP3、Three.js 模块和实验快照。
- 更新后仍看到旧内容时使用 Ctrl+F5 强制刷新。

参考：[GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
