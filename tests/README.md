# 独立无硬件测试

在子工程根运行 `npm test`。需要 Node.js 22+，不安装依赖，不访问串口或蓝牙。

- `boost_console.test.mjs`：参数、协议、版本、保存、通信模型。
- `ble_ota.test.mjs`：模拟 OTA 鉴权、分包、错误及取消。
- `static_site.test.mjs`：静态资源和 GitHub Pages 子路径兼容性。
- `privacy.test.mjs`：个人路径、令牌格式、实测地址检查及第三方依赖校验。

测试样例为虚构数据，不需要实板或固件包；真实硬件回归另行进行。
