# dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb

Dogolab ESP32-C3 浏览器上位机：USB / BLE 调参、配置备份、USB 固件更新和蓝牙 OTA。
这是独立的纯静态子工程，不是官方 DG-LAB App，也不是 C6/NNC6521 控制台。

[在线上位机](https://0ingchun.github.io/dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb/) · [源码](https://github.com/0ingchun/dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb)

## 使用

Windows 双击 [start.cmd](start.cmd)，Chrome / Edge 打开 http://127.0.0.1:8769/。
本地启动需要 Python 3，也可运行 `python serve.py`；网页不依赖后端或 CDN。
不要用 `file://` 打开；远程部署使用 HTTPS。USB / BLE 支持取决于浏览器和操作系统，推荐桌面 Chrome / Edge。

- [调参](index.html)：Boost/H桥时序、电池校准、关机时间、无线设置、爪印开关、灯亮度、故障解释。
- [USB 更新](usb-update.html)：选择 `.dogolab-fw.json`，或应用BIN + 匹配JSON模板，校验芯片、分区、镜像，默认保留 NVS。
- [新设备／空芯片首次烧录](usb-install.html)：使用完整 `.dogolab-factory.json`，先核对C3/4MB/安全状态，再明确确认整片擦除及写入四区段。会清除全部Flash数据，不是普通升级；不支持安全启动或Flash加密，不写eFuse。
- [BLE OTA](ble-update.html)：选择应用 `firmware.bin` 或完整JSON，通过调参别名连接，config-16起 / OTA 3 无需密钥、默认要求电量大于50%；旧固件请先通过 USB 升级；不承诺自动回滚，保留 USB 救援。

连接只查询，不自动开始输出。编辑自动应用 RAM，不自动持久化；“保存”才写入设备。
“记录为默认参数”是独立备份；恢复成功后自动允许App新帧，不再卡在暂停，但普通开机配置仍需点“保存”。导出配置不包含 App 波形、绑定或升级密钥。
升级前停止输出、断开其他客户端并保持供电；更新网页不等于更新固件。

## 版本与兼容性

当前配套config-22 / Web5.20：原机实测模式采用0.5µs脉宽精度，重复同强度帧不再使正在排程的相同波形失效。上位机仍识别config-19/20/21已有功能，预览按连接版本选择精度；未知版本不放行写入。蓝牙升级页已移除旧密钥迁移，仅支持免密OTA 3。版本清单来自 `release.mjs`；网页刷新不升级设备。

H桥新增“原机实测脉冲组”选项：需要配套config-19或更新版本且回报 `bridge.reference_profile=1`，旧镜像不会因版本名称相同而被视为支持。等级100时固定150µs/500µs/1ms时序，数量按默认平衡下的实测分界；不是官方完整算法。选择自动应用RAM，保存才写NVS，原有两套自定义预设及交替复现保留。降级旧固件前切回模式0并保存、导出配置；旧固件不能解码mode2记录。已完成13周期码/26视图实板验收及停止回归。

自Web5.17/config-19起，页面顶部离线显示完整正式/测试固件名称、协议与旧版支持范围；已识别的config-18保留已有功能。新增“关闭设备”：确认后停止输出、收到设备应答再断开，不保存未保存的RAM。按钮短接或外部供电可能不完全断电，设备保持停止，需重新上电；该按钮不是硬件急停替代。

### BIN / JSON / ELF

蓝牙升级可直接选本工程可配置版的应用 `firmware.bin`，无需先转JSON；不接受ELF、bootloader、其他芯片或整片合并BIN。页面会验证ESP镜像内部校验/SHA256、芯片和版本，升级中仍由设备校验。

两个升级页都有“BIN 转通用升级 JSON”：选应用BIN，再选同一硬件、相同分区和启动程序的 `.dogolab-fw.json` 模板，确认匹配后可“导出升级 JSON”。版本/正式或测试模式从BIN读取，只继承模板的分区、bootloader校验及启动选择数据，重算应用校验。模板不能证明任意外部BIN适配硬件；改过分区/启动程序时应从对应PIO工程重新打包。USB使用BIN必须匹配模板，仍会读取实板校验，不根据文件名猜写入地址。

JSON中 `parts[].data` 是各区段BIN的Base64，不是板上调参配置；普通升级包包含应用和OTA启动选择两个区段，完整首刷包另外包含启动程序和分区表。ELF包含程序/地址/调试信息及编译常量，不等同于升级包，也不包含用户已保存的NVS。所有文件选择、校验、合成和下载在本地完成，不上传服务器。

本发布版本 Web 5.16.0，对应 config-18 / 调参协议13 / BLE OTA3。兼容旧版能力由设备读回与 `release.mjs` 判定，新阈值及重启按钮要求config-18。

- 电量校准区增加报警/关机阈值，默认15%/1%，必须关机阈值低于报警阈值；连续低于或等于关机阈值10秒才关机。关机阈值0表示到0%触发，不是关闭低电量保护。
- 未连接超时时间0取消该功能，默认300秒；旧板已保存的时间不因升级覆盖。已经发生过BLE连接后的断连不重新启用这个开机计时器。
- 顶部“重启设备”先停止输出再重启，未保存编辑会丢失，不自动恢复播放。
- 新出厂Boost为50kHz、0.5%–65%；两个快捷配置分别是330µH/4.7µF和用户确认的220mH/28.2µF（规范值220000µH），只修改Boost、L/Cout，保留H桥等其他参数。41V/56V是用户历史记录，未标明峰值/Vpp，不能视作当前板实测结果或承诺。

以下为历史版本补充：
config-17 增加 OTA 状态灯：准备黄闪、传输蓝闪、校验完成绿灯、重启成功绿闪2秒、失败红色三连闪；详细说明在蓝牙升级页。沿用亮度设置，0则不亮，不修改输出控制。首次从旧版升级时传输阶段仍是旧版灯效。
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

## config-16 起的配置与升级功能

以下功能需要配套固件。网页/主机测试不能代替真实 BLE OTA 验收；网站版本更新不会自动刷写设备。

- 亮度使用 WS2812 全局 0–255，出厂 24；旧配置的百分比乘 24/100 迁移，避免突然变亮。旧固件连接仍显示旧百分比，不能混用量纲。
- 别名编辑时保留焦点和中文输入法，离开输入框才自动应用。新出厂别名为 `dogoLabSglTensC3-` 加 MAC 后六位；已有保存别名不覆盖。
- 请求频率以整数 Hz 保存；定时器读回频率独立展示，不覆盖请求频率。元件记录以七位有效数字显示，隐藏 float32 尾数；此显示不改变实际 PWM 或输出时序。
- 电量区域同时显示设备电量及最近 ADC 按当前编辑校准端点计算的电量；不是持续实时采样。
- “清除参数区”清除 c3-drive 内的开机配置与默认备份，不擦除其他 NVS、配对、应用或文件系统；不可撤销，先导出配置。清除后保持输出暂停，无线身份待重启生效。
- BLE OTA 3 不再要求密钥。默认固件检查电量严格大于 50%，可取消；擦除、写入、提交前各检查一次。关闭门槛不会取消输出停止、镜像校验或分区检查。
- BLE OTA 可选择成功提交后在新固件启动时清参数；取消/传输失败不清除。清除后仅本次开机保留蓝牙调参恢复入口，请重新保存启用设置。
- 免密 OTA 没有操作者身份认证。开启蓝牙调参时，附近可连接的人也可能升级；只在可信环境使用。
- 已移除旧版密钥迁移、读取和导出入口；蓝牙升级仅支持 OTA 3 / config-16 起，更早固件使用 USB 更新。
- USB 更新默认保留 NVS。勾选清参时，烧写后重启，再点击“连接新固件并清除参数”，读回核对后才算完成。
- `.dogolab-fw.json` 已包含应用 BIN 与校验/分区信息。两种升级页面均可提取应用 BIN；BLE可直接使用经校验的应用BIN，USB保参升级需要匹配模板，完整首刷必须使用首刷包。文件全程在本机处理。
