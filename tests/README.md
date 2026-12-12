# 独立无硬件测试

`full_backup.test.mjs`：完整备份校验、当前/保存值分离、跨板拒绝、选择恢复、失败部分提交说明及禁止自动播放/重启。实板验收不包含在Node单元测试内。

在子工程根运行 `npm test`。需要 Node.js 22+，不安装依赖，不访问串口或蓝牙。

- `boost_console.test.mjs`：参数、协议、版本、保存、通信模型。
- `config18.test.mjs`：可调低电量阈值、0秒超时、默认恢复解除暂停、重启顺序及两组Boost快捷配置。
- `ble_ota.test.mjs`：模拟 OTA 鉴权、分包、错误及取消。
- `static_site.test.mjs`：静态资源和 GitHub Pages 子路径兼容性。
- `upgrade_backup.test.mjs`：升级配置导出只读命令、当前RAM与保存状态、不完整数据拒绝、排除密钥/绑定、USB同端口交接、BLE复用连接。`backup-fixture.mjs`仅为合成设备状态，不包含实板信息。
- `usb_recovery.test.mjs`：重启控制失败/成功都不冒充启动确认，写后校验状态保留、关闭失败/超时、旧连接退出、版本不匹配拒绝、原生USB控制信号失败后的只读应答验证。
- `privacy.test.mjs`：个人路径、令牌格式、实测地址检查及第三方依赖校验。
- `clear_scope.test.mjs`：主页面、USB升级、BLE升级、IMU页均说明config-33保留IMU、旧版清参删除IMU及整片首刷删除全部记录。
- `factory_install.test.mjs`：合成首刷包、固定分区/校验检查、只读识别、双重清空确认、整片擦除及四区段校验、错误芯片/容量/安全状态拒绝。`factory-fixture.mjs`不是真实设备固件。

测试样例为虚构数据，不需要实板或固件包；真实硬件回归另行进行。

`shutdown_transport.test.mjs`使用真实Client和协议解析，验证关机/重启成功回执会完成请求，而不是等到超时。仅检查发出了命令不能证明页面操作成功。

浏览器焦点、拖动与文件选择行为不能只靠Node单测验收。总工程`tools/validation/c3_web_focus_check.cjs`和`c3_web_complete_ui.cjs`使用独立Chromium、生产Client及模拟设备，包含350ms慢回复后的继续输入与不抢回焦点；不打开实板。其他IMU、升级、首刷、撤销和不支持浏览器API的交互回归也在总工程运行，不随静态站点发布。

## 原始固件文件

`raw_firmware.test.mjs` 使用合成ESP应用镜像验证结构、内部SHA、版本识别、MD5标准向量、截断/整片/ELF拒绝；不连接硬件。实际编译产物的BIN→JSON字节一致性在总工程 `tests/raw_firmware.test.mjs` 检查，不随站点打包固件。
