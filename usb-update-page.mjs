import {downloadAppBin} from './firmware-package.mjs';
import {firmwarePicker} from './firmware-picker.mjs';
import {UsbUpdater} from './usb-updater.mjs';
import {Client,Usb} from './serial.mjs';
import {clearParameters} from './save.mjs';
import {mountUpgradeBackup} from './upgrade-backup.mjs';
let pendingClear=false;
const $=id=>document.getElementById(id);
let pkg=null,transport=null,updater=null,busy=false,logs=[],picker=null;
const backup=mountUpgradeBackup(()=>act(()=>backup.capture(new Usb())));
function log(value){logs.push({time:new Date().toISOString(),message:String(value)});if(logs.length>500)logs.shift();$('updateLog').textContent=logs.map(x=>`${x.time} ${x.message}`).join('\n');}
function message(value){$('message').textContent=value;log(value);}
function render(){
  backup.setDisabled(busy||!!transport);
  $('usbBin').disabled=busy||!pkg;
  $('clearAfterUsb').disabled=busy||!!transport||!pendingClear;
  const supported=!!navigator.serial&&isSecureContext;
  $('connectUpdate').disabled=busy||!!transport||!pkg||!supported||!$('disconnected').checked||!$('powered').checked;
  $('installUpdate').disabled=busy||!updater?.ready;
  $('rebootUpdate').disabled=busy||!updater?.verified;
  $('disconnectUpdate').disabled=busy||!transport;
  for(const id of ['packageFile','disconnected','powered','usbClear'])$(id).disabled=busy||!!transport;
  picker?.setDisabled(busy||!!transport);
}
async function act(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){message(`失败：${e.message}。未确认升级成功；不自动重试/重启。`);if(updater)updater.ready=false;}finally{busy=false;render();}}
async function release(){if(transport){try{await transport.disconnect();}finally{transport=null;updater=null;}}$('deviceInfo').textContent='未连接';}
picker=firmwarePicker({fileId:'packageFile',infoId:'packageInfo',requireUsb:true,onChange(p){
 pkg=p;$('updateProgress').value=0;render();if(p)message('升级文件本地校验通过；尚未连接或写入。');
},onError(e){pkg=null;message(e.message);render();}});
for(const id of ['disconnected','powered'])$(id).onchange=render;
$('connectUpdate').onclick=()=>act(async()=>{
  $('updateProgress').value=0;
  // Obtain the port directly in the user gesture; all code is served locally.
  const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
  try{
    if(backup.enabled)await backup.capture(new Usb({port}));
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
  if($('usbClear').checked&&Number(pkg.version.match(/config-(\d+)/)?.[1])<16)throw Error('升级后清除需要config-16或更新');
  await updater.install((i,written,total)=>{$('updateProgress').value=i===0?Math.round(written/total*90):90+Math.round(written/total*10);});
  pendingClear=$('usbClear').checked;
  $('updateProgress').value=100;
  if(pendingClear)message('固件已校验；参数尚未清除。重启并完成开机后，点击“连接新固件并清除参数”。');
});
$('rebootUpdate').onclick=()=>act(async()=>{await updater.reboot();await release();if(pendingClear)message('重启已请求；清除尚未完成。请松开按钮完成开机，再点击“连接新固件并清除参数”。');});
$('disconnectUpdate').onclick=()=>act(async()=>{await release();message('下载连接已关闭；未发送重启，板子可能仍在下载模式。');});
$('usbBin').onclick=()=>downloadAppBin(pkg);
$('clearAfterUsb').onclick=()=>act(async()=>{
  if(!pendingClear||!confirm('清除调参配置和默认备份，不可撤销；输出保持暂停，其他配对记录保留。确认？'))return;
  const client=new Client({timeout:5000});
  try{
    const r=await client.connect(new Usb());
    if(r.firmware!==pkg.version)throw Error('新固件版本未匹配，未清除');
    await clearParameters(client);pendingClear=false;message('新固件版本已确认；参数已清除并读回核对，输出保持暂停。');
  }finally{await client.close();}
});
$('saveUpdateLog').onclick=()=>{
  const data={updater:'1.0',package:pkg?{version:pkg.version,mode:pkg.mode,sha256:pkg.parts[0].sha256}:null,logs};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');
  a.href=url;a.download='dogolab-usb-update-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
addEventListener('beforeunload',e=>{if(busy||transport){e.preventDefault();e.returnValue='';}});
if(!navigator.serial||!isSecureContext)message('请用桌面 Chrome/Edge，从 localhost 或 HTTPS 打开；当前浏览器不支持 Web Serial。');
render();
