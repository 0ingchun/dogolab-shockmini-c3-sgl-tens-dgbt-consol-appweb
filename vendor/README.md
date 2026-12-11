# 固定版本浏览器依赖

`esptool-js-0.7.1.js` 来自 Espressif esptool-js 0.7.1 npm 分发的 `bundle.js`，包含上游依赖和 flasher stub。保持上游文件原样，许可证见 `LICENSE-esptool-js` 及 bundle 内标注。

来源：https://unpkg.com/esptool-js@0.7.1/bundle.js

SHA-256：`d6a4b0b7c9b747a7370cfa976164a962f56332d5faa7c3b45cdb95a2a8b1d456`

由本地网页提供，不在用户升级时从 CDN 下载执行代码。更新版本时须重新检查 API 和回归，不使用 `latest`。

Web5.22通过公开的 `ESPLoader.resetConstructors.hardReset` 注入项目内 `usb-recovery.mjs` 适配器：对ESP原生USB先置RTS、延时200ms、再释放RTS，DTR保持低。固定0.7.1 bundle的HardReset缺少前置RTS置位，且Transport.setRTS会追加DTR请求；适配器直接调用原生SerialPort.setSignals，避免复位后向已重新枚举的旧接口补发DTR。第三方bundle保持原哈希；重启控制返回值不作为启动成功证明，必须另行读取目标固件版本。
