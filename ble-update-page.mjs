import {parsePackage,PACKAGE_LIMIT} from './firmware-package.mjs';
import {BleOta,OTA_UUIDS,readUsbOtaKey} from './ble-ota.mjs';
const $=id=>document.getElementById(id);
let pkg=null,device=null,ota=null,busy=false,uploading=false,generation=0,preparing=false,cancelRequested=false;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const message=s=>$('otaMessage').textContent=s;
function render(){
 const key=/^[0-9a-f]{64}$/i.test($('otaKey').value);
 $('otaConnect').disabled=busy||!!device||!pkg||!key||!$('otaConfirm').checked||!navigator.bluetooth||!isSecureContext;
 $('otaUpload').disabled=busy||!ota?.pkg||ota.ready;$('otaReboot').disabled=busy||!ota?.ready;
 $('otaCancel').disabled=!uploading;$('otaDisconnect').disabled=busy||!device;
 $('readKey').disabled=busy||!!device||!navigator.serial;$('downloadKey').disabled=busy||!key;
 for(const id of ['otaFile','otaKey','otaConfirm'])$(id).disabled=busy||!!device;
}
async function act(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){message(`未完成：${e.message}。未确认升级成功。`);}finally{busy=false;uploading=false;render();}}
function disconnect(){if(ota)ota.cancel();device?.gatt.disconnect();device=null;ota=null;$('otaDevice').textContent='未连接';}
$('otaKey').oninput=render;$('otaConfirm').onchange=render;
$('otaFile').onchange=async()=>{const gen=++generation;pkg=null;$('otaProgress').value=0;render();try{
 const f=$('otaFile').files[0];if(!f)return;if(f.size>PACKAGE_LIMIT)throw Error('升级包过大');
 const p=await parsePackage(await f.text());if(gen!==generation)return;
 if(Number(p.version.match(/config-(\d+)/)?.[1])<13)throw Error('请选择config-13或更新，旧版OTA存在擦除断链问题');pkg=p;
 $('otaPackage').textContent=`${pkg.version}\n${pkg.mode==='production'?'正常按键正式版':'按键保持测试版'}\n应用 ${pkg.parts[0].size} 字节`;
 }catch(e){if(gen===generation){$('otaPackage').textContent=e.message;message(e.message);}}finally{render();}};
$('readKey').onclick=()=>act(async()=>{const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});$('otaKey').value=await readUsbOtaKey(port);message('已读取本板密钥，输出保持暂停。请保存密钥，再连接蓝牙。');});
$('downloadKey').onclick=()=>{const url=URL.createObjectURL(new Blob([$('otaKey').value+'\n'],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download='dogolab-ota-key.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
async function attach(selected){
 const server=await selected.gatt.connect(),s=await server.getPrimaryService(OTA_UUIDS.service),chars={};
 for(const id of ['control','data','status','nonce','info'])chars[id]=await s.getCharacteristic(OTA_UUIDS[id]);
 const active=new BleOta(chars);const info=await active.authorize(pkg,$('otaKey').value);
 ota=active;$('otaDevice').textContent=`${selected.name||'调参设备'}\n当前 ${info.firmware}\nOTA协议 ${info.ota_protocol}`;
 return active;
}
$('otaConnect').onclick=()=>act(async()=>{
 try{
  device=await navigator.bluetooth.requestDevice({filters:[{services:[OTA_UUIDS.advertised]}],optionalServices:[OTA_UUIDS.service]});
  const selected=device;
  device.addEventListener('gattserverdisconnected',()=>{if(device!==selected)return;if(ota)ota.cancel();ota=null;if(!preparing)device=null;$('otaDevice').textContent=preparing?'预擦除重启中…':'已断开';render();});
  await attach(device);message('鉴权通过，尚未写入。请在30秒内开始升级。');
 }catch(e){disconnect();throw e;}
});
$('otaUpload').onclick=()=>act(async()=>{if(!confirm(`通过蓝牙升级为 ${pkg.version}？\n升级期间停止输出，请保持供电。`))return;
 uploading=true;cancelRequested=false;preparing=true;render();const selected=device;
 try{
  // Reauthorize in case the user spent more than 30 seconds reading the page.
  await ota.authorize(pkg,$('otaKey').value);
  if(cancelRequested)throw Error('已取消，未开始预擦除');
  await ota.prepare();
  message('正在重启并预擦除备用分区，将自动重连。保持供电；正式版若一直按住按钮，请松手。');
  await sleep(5000);let active,lastError;
  for(let attempt=0;attempt<8&&!active;attempt++){
   if(cancelRequested)throw Error('已取消：预擦除可能已经完成，但不会写入或切换固件');
   try{active=await attach(selected);}catch(e){lastError=e;selected.gatt.disconnect();await sleep(1500);}
  }
  if(!active)throw lastError||Error('预擦除后无法重连，请确认设备已开机');
  preparing=false;
  if(cancelRequested){await active.command('CANCEL',0);throw Error('已取消，未切换固件');}
  message('正在写入备用应用分区…');const started=performance.now();
  await active.upload((n,total)=>{
    $('otaProgress').value=n/total*100;const elapsed=(performance.now()-started)/1000,rate=elapsed>0?n/elapsed:0;
    const remaining=rate>0?Math.ceil((total-n)/rate):0;
    message(`已传输 ${n} / ${total} 字节（${(100*n/total).toFixed(1)}%）\n${(rate/1024).toFixed(1)} KB/s · 已用 ${Math.floor(elapsed)} 秒${elapsed>3?' · 预计剩余 '+remaining+' 秒':''}`);
  });message('SHA-256和镜像校验通过；尚未切换启动分区，请在30秒内点击重启。');
 }catch(e){disconnect();throw e;}finally{preparing=false;}
});
$('otaCancel').onclick=()=>{cancelRequested=true;ota?.cancel();message('正在等待当前包或预擦除结束并取消，不切换启动分区…');};
$('otaReboot').onclick=()=>act(async()=>{await ota.reboot();message('已提交切换并请求重启；请重新连接调参页核对实际版本。');});
$('otaDisconnect').onclick=()=>{disconnect();message('已断开；未点击重启则不会切换启动分区。');render();};
addEventListener('beforeunload',e=>{if(busy||device){e.preventDefault();e.returnValue='';}});render();
