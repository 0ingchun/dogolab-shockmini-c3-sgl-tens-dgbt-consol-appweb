import {parsePackage,PACKAGE_LIMIT} from './firmware-package.mjs';
import {UsbUpdater} from './usb-updater.mjs';
const $=id=>document.getElementById(id);
let pkg=null,transport=null,updater=null,busy=false,logs=[],readGeneration=0;
function log(value){logs.push({time:new Date().toISOString(),message:String(value)});if(logs.length>500)logs.shift();$('updateLog').textContent=logs.map(x=>`${x.time} ${x.message}`).join('\n');}
function message(value){$('message').textContent=value;log(value);}
function render(){
  const supported=!!navigator.serial&&isSecureContext;
  $('connectUpdate').disabled=busy||!!transport||!pkg||!supported||!$('disconnected').checked||!$('powered').checked;
  $('installUpdate').disabled=busy||!updater?.ready;
  $('rebootUpdate').disabled=busy||!updater?.verified;
  $('disconnectUpdate').disabled=busy||!transport;
  for(const id of ['packageFile','disconnected','powered'])$(id).disabled=busy||!!transport;
}
async function act(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){message(`失败：${e.message}。未确认升级成功；不自动重试/重启。`);if(updater)updater.ready=false;}finally{busy=false;render();}}
async function release(){if(transport){try{await transport.disconnect();}finally{transport=null;updater=null;}}$('deviceInfo').textContent='未连接';}
$('packageFile').onchange=async()=>{
  const generation=++readGeneration;pkg=null;$('updateProgress').value=0;render();
  try{const file=$('packageFile').files[0];if(!file){$('packageInfo').textContent='尚未选择';return;}if(file.size>PACKAGE_LIMIT)throw Error('文件过大');
    const parsed=await parsePackage(await file.text());if(generation!==readGeneration)return;pkg=parsed;
    $('packageInfo').textContent=`${pkg.version}\n${pkg.mode==='production'?'正式版：正常长按开关机':'按键保持测试版：自动锁存供电，忽略正常开关机按键'}\n应用 ${pkg.parts[0].size} 字节\nSHA-256 ${pkg.parts[0].sha256}`;
    message('升级包本地校验通过；尚未连接或写入。');
  }catch(e){if(generation!==readGeneration)return;$('packageInfo').textContent=e.message;message(e.message);}finally{render();}
};
for(const id of ['disconnected','powered'])$(id).onchange=render;
$('connectUpdate').onclick=()=>act(async()=>{
  $('updateProgress').value=0;
  // Obtain the port directly in the user gesture; all code is served locally.
  const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
  try{
    const {ESPLoader,Transport}=await import('./vendor/esptool-js-0.7.1.js');
    transport=new Transport(port,false);
    const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},write:log,writeLine:log},debugLogging:false});
    message('进入下载模式并识别芯片；可能需要保持电源键按住。');
    await loader.main('usb_reset');updater=new UsbUpdater(loader,message);
    const info=await updater.inspect(pkg);$('deviceInfo').textContent=`ESP32-C3 · MAC ${info.mac}\n分区一致，参数区已记录校验值。`;
    message('设备检查通过。尚未写入，请核对版本后点“开始写入固件”。');
  }catch(e){await release();throw e;}
});
$('installUpdate').onclick=()=>act(async()=>{
  if(!confirm(`向当前设备写入 ${pkg.version}\n${pkg.mode==='production'?'正常按键正式版':'按键保持测试版'}\n请保持供电，确认开始？`))return;
  await updater.install((i,written,total)=>{$('updateProgress').value=i===0?Math.round(written/total*90):90+Math.round(written/total*10);});
  $('updateProgress').value=100;
});
$('rebootUpdate').onclick=()=>act(async()=>{await updater.reboot();await release();});
$('disconnectUpdate').onclick=()=>act(async()=>{await release();message('下载连接已关闭；未发送重启，板子可能仍在下载模式。');});
$('saveUpdateLog').onclick=()=>{
  const data={updater:'1.0',package:pkg?{version:pkg.version,mode:pkg.mode,sha256:pkg.parts[0].sha256}:null,logs};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');
  a.href=url;a.download='dogolab-usb-update-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
addEventListener('beforeunload',e=>{if(busy||transport){e.preventDefault();e.returnValue='';}});
if(!navigator.serial||!isSecureContext)message('请用桌面 Chrome/Edge，从 localhost 或 HTTPS 打开；当前浏览器不支持 Web Serial。');
render();
