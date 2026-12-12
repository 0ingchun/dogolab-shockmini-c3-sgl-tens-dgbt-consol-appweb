import {PACKAGE_LIMIT} from './firmware-package.mjs';
import {parseFactoryPackage,buildFactoryFromBins,downloadFactoryPackage,FACTORY_REGIONS} from './factory-package.mjs';
import {FactoryInstaller} from './factory-installer.mjs';
import {Client,Usb} from './serial.mjs';
import {mountUpgradeBackup} from './upgrade-backup.mjs';
import {rebootVerified,releaseDownload,bootSummary,c3ResetConstructors,startupHint} from './usb-recovery.mjs';
const $=id=>document.getElementById(id);
let pkg=null,transport=null,installer=null,info=null,busy=false,reading=false,generation=0,logs=[];
let receipt=null,bootVerified=false;
const binIds=['factoryBootBin','factoryTableBin','factoryAppBin','factorySelectorBin'];
const backup=mountUpgradeBackup(()=>act(()=>backup.capture(new Usb())));
function log(value){logs.push({time:new Date().toISOString(),message:String(value)});if(logs.length>500)logs.shift();$('factoryOutput').textContent=logs.map(x=>`${x.time} ${x.message}`).join('\n');}
function message(value){$('factoryMessage').textContent=value;log(value);}
function render(){
 const locked=busy||!!transport;
 backup.setDisabled(locked);
 for(const id of ['factorySource','factoryFile','factoryBinsMatch',...binIds,'factoryBoard','factoryPower'])$(id).disabled=locked;
 const bins=$('factorySource').value==='bins';
 $('factoryJsonFields').hidden=bins;$('factoryBinFields').hidden=!bins;
 $('factoryExport').disabled=busy||reading||!pkg;
 $('factoryErase').disabled=busy||!!installer?.started;
 $('factoryConnect').disabled=locked||reading||!pkg||!navigator.serial||!isSecureContext||!$('factoryBoard').checked||!$('factoryPower').checked;
 const missing=[];
 if(!navigator.serial||!isSecureContext)missing.push('请用桌面Chrome/Edge，经HTTPS或localhost打开（需要Web Serial）');
 if(reading)missing.push('文件正在校验');
 else if(!pkg)missing.push(bins?'请选齐四个BIN，确认同套构建，并通过上方文件校验':'请先选择有效的完整首刷JSON，并通过上方文件校验');
 if(!$('factoryBoard').checked)missing.push('勾选硬件与断开App确认');
 if(!$('factoryPower').checked)missing.push('勾选稳定供电确认');
 $('factoryConnectHint').textContent=busy?'正在处理，请稍候。':transport?'已连接下载会话；更换文件前先断开。':missing.length?'暂不可连接：'+missing.join('；')+'。':'已就绪，点击“连接并检查芯片”。此步骤不擦除；清空确认仅在实际首刷前勾选。';
 $('factoryDisconnect').disabled=busy||!transport;
 $('factoryInstall').disabled=busy||!installer?.ready||!$('factoryErase').checked;
 $('factoryReboot').disabled=busy||!installer?.verified;
 $('factoryVerify').disabled=locked||reading||!(receipt||pkg)||!navigator.serial;
 $('factoryState').textContent=receipt?`写入校验：四区段已通过（${receipt.version}）\n启动验证：${bootVerified?'已通过':'尚未确认，请连接验证'}`:'尚无本页首刷校验记录；可选择首刷包后只验证启动，不必再次擦除。';
}
async function act(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){message(`${receipt?'四区段写入校验已通过；后续操作未完成':'操作未完成'}：${e.message}。不自动重试、擦除或重启。`);if(installer)installer.ready=false;}finally{busy=false;render();}}
async function release(){const old=transport;transport=null;installer=null;info=null;$('factoryDevice').textContent='已退出旧下载会话';const warning=await releaseDownload(old);if(warning)log(warning);return warning;}
async function refreshPackage(){
 if(busy||transport)return;const gen=++generation;pkg=null;reading=true;$('factoryErase').checked=false;render();
 try{
  let parsed;
  if($('factorySource').value==='bins'){
    const files=binIds.map(id=>$(id).files[0]);
    const missing=files.flatMap((f,i)=>f?[]:[FACTORY_REGIONS[i].name]);
    if(missing.length){$('factoryPackage').textContent='尚缺BIN：'+missing.join('、');return;}
    files.forEach((f,i)=>{const r=FACTORY_REGIONS[i];if(!/\.bin$/i.test(f.name)||f.size<r.min||f.size>r.max)throw Error(`${r.name}：请选择大小为${r.min}–${r.max}字节的原始BIN`);});
    if(!$('factoryBinsMatch').checked){$('factoryPackage').textContent='四个BIN已选择；请确认来自同一套匹配本板的构建。';return;}
    const inputs={};for(let i=0;i<files.length;i++)inputs[FACTORY_REGIONS[i].name]=await files[i].arrayBuffer();
    parsed=await buildFactoryFromBins(inputs);
  }else{
    const file=$('factoryFile').files[0];if(!file){$('factoryPackage').textContent='尚未选择完整首刷JSON';return;}
    if(file.size>PACKAGE_LIMIT)throw Error('首刷包过大');
    parsed=await parseFactoryPackage(await file.text());
  }
  if(gen!==generation)return;pkg=parsed;
  $('factoryPackage').textContent=`${pkg.version}\n${pkg.mode==='production'?'正常长按开关机正式版':'按键保持测试版：忽略正常开关机按键'} · 4MB\n${pkg.parts.map(x=>`${x.name}: ${x.size}字节 @ 0x${x.offset.toString(16)}`).join('\n')}`;
  message(receipt?`新选择 ${pkg.version}，此文件尚未写入。上次已写入 ${receipt.version} 的记录保留；“验证版本”仍核对上次已写入版本。`:'完整首刷包校验通过，尚未连接/擦除。');
 }catch(e){if(gen!==generation)return;$('factoryPackage').textContent=e.message;message(e.message);}
 finally{if(gen===generation){reading=false;render();}}
}
$('factoryFile').onchange=refreshPackage;
for(const id of binIds)$(id).onchange=()=>{$('factoryBinsMatch').checked=false;refreshPackage();};
$('factorySource').onchange=()=>{$('factoryBinsMatch').checked=false;refreshPackage();};
$('factoryBinsMatch').onchange=refreshPackage;
$('factoryExport').onclick=()=>{if(!busy&&!reading&&pkg)downloadFactoryPackage(pkg);};
for(const id of ['factoryBoard','factoryPower','factoryErase'])$(id).onchange=render;
$('factoryConnect').onclick=()=>act(async()=>{
 if(reading||!pkg||!$('factoryBoard').checked||!$('factoryPower').checked)throw Error('请先完成文件校验及连接前确认');
 $('factoryErase').checked=false;
 const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x303a,usbProductId:0x1001}]});
 // Keep the previous verified receipt until a new destructive install begins.
 try{
  if(backup.enabled)await backup.capture(new Usb({port}));
  const {ESPLoader,Transport}=await import('./vendor/esptool-js-0.7.1.js');transport=new Transport(port,false);
  const loader=new ESPLoader({transport,baudrate:115200,resetConstructors:c3ResetConstructors,terminal:{clean(){},write:log,writeLine:log},debugLogging:false});
  await loader.main('usb_reset');installer=new FactoryInstaller(loader,message);info=await installer.inspect(pkg);
  $('factoryDevice').textContent=`ESP32-C3 · ${info.flash} · MAC ${info.mac}\n检查通过；尚未擦除或写入。`;
  message('请再次核对目标MAC；勾选清空确认后，才可开始首刷。');
 }catch(e){await release();throw e;}
});
$('factoryInstall').onclick=()=>act(async()=>{
 if(!$('factoryErase').checked)throw Error('尚未确认清空Flash');
 if(!confirm(`向 MAC ${info.mac} 首次烧录 ${pkg.version}？\n将清空整片4MB Flash：旧固件、参数、绑定和文件系统全部丢失。\n不可撤销，请保持供电。`))return;
 receipt=null;bootVerified=false;render();
 $('factoryProgress').value=0;const total=pkg.parts.reduce((sum,p)=>sum+p.size,0);
 await installer.install({eraseConfirmed:true},(i,written,size)=>{const before=pkg.parts.slice(0,i).reduce((sum,p)=>sum+p.size,0);$('factoryProgress').value=100*(before+pkg.parts[i].size*written/size)/total;});
 $('factoryProgress').value=100;
 receipt={version:pkg.version,mode:pkg.mode};bootVerified=false;
});
$('factoryReboot').onclick=()=>act(async()=>{
 if(!installer?.verified)throw Error('写后校验尚未通过');
 const active=installer,old=transport;transport=null;installer=null;info=null;
 const result=await rebootVerified(active,old);$('factoryDevice').textContent='已退出旧下载会话';
 message(`四区段写入校验已通过。${result.resetAcknowledged?'重启请求已发送，启动尚待验证。':'重启控制未确认，可能是USB重新枚举，不代表写入失败。'}\n${result.warning}\n${startupHint(receipt?.mode)}再点击“连接设备并验证版本（不擦除）”。不要重复整片擦除。`);
});
$('factoryVerify').onclick=()=>act(async()=>{
 const client=new Client({timeout:6000});bootVerified=false;
 try{const r=await client.connect(new Usb({onWarning:log}));message(bootSummary(r,receipt?.version||pkg?.version));bootVerified=true;}
 finally{await client.close();}
});
$('factoryDisconnect').onclick=()=>act(async()=>{await release();$('factoryErase').checked=false;message('已关闭下载连接，没有发送重启。');});
$('factoryLog').onclick=()=>{
 const data={mode:'factory',written:receipt,boot_verified:bootVerified,package:pkg?{version:pkg.version,parts:pkg.parts.map(({name,offset,size,sha256})=>({name,offset,size,sha256}))}:null,logs};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='dogolab-c3-factory-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
addEventListener('beforeunload',e=>{if(busy||transport){e.preventDefault();e.returnValue='';}});
if(!navigator.serial||!isSecureContext)message('请在桌面Chrome/Edge中使用localhost或HTTPS；当前环境不支持Web Serial。');render();
