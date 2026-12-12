import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('all clear entry pages distinguish preserved IMU from legacy deletion',()=>{
  for(const file of ['index.html','usb-update.html','ble-update.html','imu.html']){
    const text=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    assert.match(text,/config-33及以后仅删除主调参配置和默认备份，保留IMU设置与校准/,file);
    assert.match(text,/旧固件清参还会删除IMU记录/,file);
    assert.match(text,/整片首刷仍会清除全部记录/,file);
  }
});
