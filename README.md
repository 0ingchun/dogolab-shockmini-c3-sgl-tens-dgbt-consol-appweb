# dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb

Dogolab ESP32-C3 浏览器上位机：USB / BLE 调参、配置备份、USB 固件更新和蓝牙 OTA。
这是独立的纯静态子工程，不是官方 DG-LAB App，也不是 C6/NNC6521 控制台。

[在线上位机](https://0ingchun.github.io/dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb/) · [源码](https://github.com/0ingchun/dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb)

## 使用

Windows 双击 [start.cmd](start.cmd)，Chrome / Edge 打开 http://127.0.0.1:8769/。
本地启动需要 Python 3，也可运行 `python serve.py`；网页不依赖后端或 CDN。
不要用 `file://` 打开；远程部署使用 HTTPS。USB / BLE 支持取决于浏览器和操作系统，推荐桌面 Chrome / Edge。

- [调参](index.html)：Boost/H桥时序、电池校准、关机时间、无线设置、爪印开关、灯亮度、故障解释。
- [USB 更新](usb-update.html)：本地选择 `.dogolab-fw.json`，校验芯片、分区、镜像，保留 NVS。
- [BLE OTA](ble-update.html)：通过调参别名连接，需 OTA 2 固件和本板升级密钥；不承诺自动回滚，保留 USB 救援。

连接只查询，不自动开始输出。编辑自动应用 RAM，不自动持久化；“保存”才写入设备。
“记录为默认参数”是独立备份；恢复后需核对并保存。导出配置不包含 App 波形、绑定或升级密钥。
升级前停止输出、断开其他客户端并保持供电；更新网页不等于更新固件。

## 版本与兼容性

当前 Web 5.12.1，对应 config-15 / 调参协议 11 / BLE OTA 2；以设备读回与 `release.mjs` 判定兼容性。
config-15 仍有 Windows 端偶发 GATT 连接重试问题，版本匹配不代表硬件稳定性验收通过。

`release.mjs` 随发布提供兼容版本信息，运行网页不需要固件源码。
不要为了部署网页修改协议或固件版本。

## GitHub Pages 发布

仓库与网站统一使用名称 **dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb**。

1. 把本目录内容（包括 `.github`，不包括 `dist/`、日志、密钥）放入独立仓库根目录；不要上传整个硬件工程。
2. 使用 `main` 分支；在 Settings → Pages → Build and deployment 选择 **GitHub Actions**。
3. 推送后工作流执行无硬件测试、白名单打包，发布 `dist/`。
4. 地址为 `https://<用户名>.github.io/dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb/`；支持其他仓库名，资源均为相对路径。

[部署工作流](.github/workflows/pages.yml) 仅在本子工程成为仓库根目录时自动生效，嵌套在主工程里不会部署。
发布方式依据 [GitHub Pages 官方说明](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
站点不包含固件包、抓包、日志和密钥；升级包由用户本地选择。
第三方许可见 [vendor](vendor/README.md)。本项目自身开源许可证尚未选定，不代表已授权任意再分发。

## 开发与验证

需要 Node.js 22+；无 npm 依赖，无需 `npm install`。在本目录运行：

```powershell
npm test
npm run build
```

`dist/` 是可重新生成的静态产物；构建采用白名单，发现额外文件会拒绝发布，避免混入本地配置。
测试不操作硬件，测试通过不等于实板验收。仓库不包含个人配置、实验日志或升级密钥。

## 文件分类

| 路径 | 用途 |
| --- | --- |
| `index.html`、`app.mjs`、`style.css` | 调参界面 |
| `model.mjs`、`serial.mjs`、`save.mjs`、`sliders.mjs`、`config-file.mjs` | 协议、通信和交互 |
| `usb-*`、`ble-*`、`firmware-package.mjs` | 更新入口和实现 |
| `release.mjs` | 自动生成的版本信息 |
| `build.mjs`、`package.json` | 独立测试和静态打包 |
| [tests](tests/README.md) | 无硬件测试 |
| [vendor](vendor/README.md) | 固定版本依赖和许可 |
| [.github](.github/README.md) | 独立仓库发布配置 |
