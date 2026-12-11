# 独立无硬件测试

在子工程根运行 `npm test`。需要 Node.js 22+，不安装依赖，不访问串口或蓝牙。

- `boost_console.test.mjs`：参数、协议、版本、保存、通信模型。
- `config18.test.mjs`：可调低电量阈值、0秒超时、默认恢复解除暂停、重启顺序及两组Boost快捷配置。
- `ble_ota.test.mjs`：模拟 OTA 鉴权、分包、错误及取消。
- `static_site.test.mjs`：静态资源和 GitHub Pages 子路径兼容性。
- `upgrade_backup.test.mjs`：升级配置导出只读命令、当前RAM与保存状态、不完整数据拒绝、排除密钥/绑定、USB同端口交接、BLE复用连接。`backup-fixture.mjs`仅为合成设备状态，不包含实板信息。
- `usb_recovery.test.mjs`：重启控制失败/成功都不冒充启动确认，写后校验状态保留、关闭失败/超时、旧连接退出、版本不匹配拒绝、原生USB控制信号失败后的只读应答验证。
- `privacy.test.mjs`：个人路径、令牌格式、实测地址检查及第三方依赖校验。
- `factory_install.test.mjs`：合成首刷包、固定分区/校验检查、只读识别、双重清空确认、整片擦除及四区段校验、错误芯片/容量/安全状态拒绝。`factory-fixture.mjs`不是真实设备固件。

测试样例为虚构数据，不需要实板或固件包；真实硬件回归另行进行。

## 原始固件文件

`raw_firmware.test.mjs` 使用合成ESP应用镜像验证结构、内部SHA、版本识别、MD5标准向量、截断/整片/ELF拒绝；不连接硬件。实际编译产物的BIN→JSON字节一致性在总工程 `tests/raw_firmware.test.mjs` 检查，不随站点打包固件。
