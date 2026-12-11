import {PACKAGE_LIMIT} from './firmware-package.mjs';
import {parseFactoryPackage} from './factory-package.mjs';
import {FactoryInstaller} from './factory-installer.mjs';
import {Usb} from './serial.mjs';
import {mountUpgradeBackup} from './upgrade-backup.mjs';
const $=id=>document.getElementById(id);
let pkg=null,transport=null,installer=null,info=null,busy=false,reading=false,generation=0,logs=[];
const backup=mountUpgradeBackup(()=>act(()=>backup.capture(new Usb())));
function log(value){logs.push({time:new Date().toISOString(),message:String(value)});if(logs.length>500)logs.shift();$('factoryOutput').textContent=logs.map(x=>`${x.time} ${x.message}`).join('\n');}
function message(value){$('factoryMessage').textContent=value;log(value);}
function render(){
 const locked=busy||!!transport;
 backup.setDisabled(locked);
 for(const id of ['factoryFile','factoryBoard','factoryPower'])$(id).disabled=locked;
 $('factoryErase').disabled=busy||!!installer?.started;
 $('factoryConnect').disabled=locked||reading||!pkg||!navigator.serial||!isSecureContext||!$('factoryBoard').checked||!$('factoryPower').checked;
 $('factoryDisconnect').disabled=busy||!transport;
 $('factoryInstall').disabled=busy||!installer?.ready||!$('factoryErase').checked;
 $('factoryReboot').disabled=busy||!installer?.verified;
}
async function act(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){message(`未完成：${e.message}。不自动重试或重启；若已擦除，旧数据无法由本页面恢复。`);if(installer)installer.ready=false;}finally{busy=false;render();}}
async function release(){try{if(transport)await transport.disconnect();}finally{transport=null;installer=null;info=null;$('factoryDevice').textContent='未连接';}}
$('factoryFile').onchange=async()=>{
 if(busy||transport)return;const gen=++generation;pkg=null;reading=true;$('factoryErase').checked=false;render();
 try{
  const file=$('factoryFile').files[0];if(!file){$('factoryPackage').textContent='尚未选择';return;}
  if(file.size>PACKAGE_LIMIT)throw Error('首刷包过大');
  const parsed=await parseFactoryPackage(await file.text());if(gen!==generation)return;pkg=parsed;
  $('factoryPackage').textContent=`${pkg.version}\n${pkg.mode==='production'?'正常长按开关机正式版':'按键保持测试版：忽略正常开关机按键'} · 4MB\n${pkg.parts.map(x=>`${x.name}: ${x.size}字节 @ 0x${x.offset.toString(16)}`).join('\n')}`;
  message('完整首刷包校验通过，尚未连接/擦除。');
 }catch(e){if(gen!==generation)return;$('factoryPackage').textContent=e.message;message(e.message);}
 finally{if(gen===generation){reading=false;render();}}
};
for(const id of ['factoryBoard','factoryPower','factoryErase'])$(id).onchange=render;
$('factoryConnect').onclick=()=>act(async()=>{
 $('factoryErase').checked=false;
 const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
 try{
  if(backup.enabled)await backup.capture(new Usb({port}));
  const {ESPLoader,Transport}=await import('./vendor/esptool-js-0.7.1.js');transport=new Transport(port,false);
  const loader=new ESPLoader({transport,baudrate:115200,terminal:{clean(){},write:log,writeLine:log},debugLogging:false});
  await loader.main('usb_reset');installer=new FactoryInstaller(loader,message);info=await installer.inspect(pkg);
  $('factoryDevice').textContent=`ESP32-C3 · ${info.flash} · MAC ${info.mac}\n检查通过；尚未擦除或写入。`;
  message('请再次核对目标MAC；勾选清空确认后，才可开始首刷。');
 }catch(e){await release();throw e;}
});
$('factoryInstall').onclick=()=>act(async()=>{
 if(!$('factoryErase').checked)throw Error('尚未确认清空Flash');
 if(!confirm(`向 MAC ${info.mac} 首次烧录 ${pkg.version}？\n将清空整片4MB Flash：旧固件、参数、绑定和文件系统全部丢失。\n不可撤销，请保持供电。`))return;
 $('factoryProgress').value=0;const total=pkg.parts.reduce((sum,p)=>sum+p.size,0);
 await installer.install({eraseConfirmed:true},(i,written,size)=>{const before=pkg.parts.slice(0,i).reduce((sum,p)=>sum+p.size,0);$('factoryProgress').value=100*(before+pkg.parts[i].size*written/size)/total;});
 $('factoryProgress').value=100;
});
$('factoryReboot').onclick=()=>act(async()=>{await installer.reboot();await release();message('已请求重启。请按正常方式完成开机，再连接调参页读取版本；烧录校验不等于实板功能验收。');});
$('factoryDisconnect').onclick=()=>act(async()=>{await release();$('factoryErase').checked=false;message('已关闭下载连接，没有发送重启。');});
$('factoryLog').onclick=()=>{
 const data={mode:'factory',package:pkg?{version:pkg.version,parts:pkg.parts.map(({name,offset,size,sha256})=>({name,offset,size,sha256}))}:null,logs};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='dogolab-c3-factory-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
addEventListener('beforeunload',e=>{if(busy||transport){e.preventDefault();e.returnValue='';}});
if(!navigator.serial||!isSecureContext)message('请在桌面Chrome/Edge中使用localhost或HTTPS；当前环境不支持Web Serial。');render();
