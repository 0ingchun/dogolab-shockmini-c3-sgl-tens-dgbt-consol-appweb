import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const tag=(html,id)=>{const found=html.match(new RegExp(`<button\\b[^>]*\\bid="${id}"[^>]*>`));assert.ok(found,`${id} exists`);return found[0];};
test('destructive and reboot actions are consistently marked red',()=>{
  const pages={
    'index.html':['recordDefault','restoreDefault','clearParameters','restartDevice','shutdownDevice','discardChanges'],
    'usb-update.html':['installUpdate','rebootUpdate','clearAfterUsb'],
    'usb-install.html':['factoryInstall','factoryReboot'],
    'ble-update.html':['otaUpload','otaReboot'],
  };
  for(const [page,ids] of Object.entries(pages))for(const id of ids)assert.match(tag(read(page),id),/class="danger"/,`${page}: ${id}`);
});
test('clear/erase options have explicit red loss warnings and remain opt-in',()=>{
  for(const [page,id] of [['usb-update.html','usbClear'],['ble-update.html','otaClear'],['usb-install.html','factoryErase']]){
    const label=read(page).match(new RegExp(`<label\\b[^>]*>(?:(?!</label>)[\\s\\S])*\\bid="${id}"(?:(?!</label>)[\\s\\S])*</label>`))?.[0];
    assert.ok(label,`${id} label`);assert.match(label,/class="danger-note"/);assert.match(label,/危险/);assert.match(label,/删除|擦除/);
    assert.doesNotMatch(label.match(/<input\b[^>]*>/)[0],/\bchecked\b/);
  }
});
test('non-destructive recovery and exports do not look like destructive actions',()=>{
  for(const [page,ids] of Object.entries({'index.html':['exportConfig','query'],'usb-update.html':['cancelUsbClear','verifyUpdate','saveUpdateLog'],'usb-install.html':['factoryVerify','factoryLog'],'ble-update.html':['otaCancel']})){
    for(const id of ids)assert.doesNotMatch(tag(read(page),id),/class="danger"/);
  }
  const css=read('style.css');assert.match(css,/button\.danger:hover:not\(:disabled\)/);assert.match(css,/\.danger-note input\[type=checkbox\]/);
});
