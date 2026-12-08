# Pages 发布

`pages.yml` 在独立仓库 `main` 推送或手动触发时测试、白名单打包并发布。
Settings → Pages 的 Source 须设为 GitHub Actions。仅上传 `dist/`。
更换默认分支需修改 `branches`；工作流不会连接或刷写硬件。
