import {Client,Usb,Ble} from './serial.mjs';
import {captureFullBackup,restoreFullBackup,validateBundle,RECORD_NAMES} from './full-backup.mjs';
import {downloadDeviceConfig} from './upgrade-backup.mjs';
import {restartDevice} from './save.mjs';
import {WEB_VERSION,supportedFirmwareText} from './model.mjs';
const $=id=>document.getElementById(id);let client=null,busy=false,bundle=null,expected=null,lines=[];
$('footer').textContent=`Web ${WEB_VERSION}`;$('version').textContent=supportedFirmwareText();
const log=(dir,text)=>{lines.push(`${dir} ${text}`);if(lines.length>150)lines.shift();$('log').textContent=lines.join('\n');};
const notice=text=>$('status').textContent=text;
function render(){const connected=!!client?.connected,ready=connected&&client.last?.backup_supported&&!client.last?.power?.off;
  for(const id of ['usb','ble'])$(id).disabled=busy||connected;
  $('disconnect').disabled=busy||!connected;$('capture').disabled=busy||!ready;$('restore').disabled=busy||!ready||!bundle;
  $('restart').disabled=busy||!connected;$('verify').disabled=busy||!ready||!expected;
  for(const id of ['file','main','defaults','imu','mainSource','imuSource'])$(id).disabled=busy;
}
async function act(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){notice(`未完成：${e.message}`);log('ERROR',e.message);}finally{busy=false;render();}}
function connect(transport){return act(async()=>{client=new Client({timeout:15000,log,lost:e=>{notice(e.message);render();}});const r=await client.connect(transport);notice(r.power?.off?`设备已关机：${r.power.reason}；可明确重启，不会自动恢复输出。`:`已连接 ${r.firmware}；${r.backup_supported?'支持完整备份':'请先升级config-34'}`);});}
$('usb').onclick=()=>connect(new Usb());$('ble').onclick=()=>connect(new Ble());
$('disconnect').onclick=()=>act(async()=>{await client.close();notice('已断开；未改变输出或参数。');});
$('capture').onclick=()=>act(async()=>{const data=await captureFullBackup(client);downloadDeviceConfig(data);notice('完整配置已读取并发起JSON下载，请确认文件已保存。');});
$('file').onchange=()=>act(async()=>{bundle=null;$('preview').textContent='';const f=$('file').files[0];if(!f)return;if(f.size>32768)throw Error('配置文件超过32KB');
  const checked=validateBundle(JSON.parse(await f.text()));bundle=checked.data;
  $('preview').textContent=`来源设备：${bundle.device_id}\n${checked.decoded.map((x,i)=>`${RECORD_NAMES[i]}：${x?JSON.stringify(x,null,2):'未保存（选中恢复将删除目标项）'}`).join('\n')}`;
  notice('文件校验通过，仅预览，尚未写入设备。');});
$('restore').onclick=()=>act(async()=>{
  const slots=[...($('main').checked?[1]:[]),...($('defaults').checked?[2]:[]),...($('imu').checked?[4]:[])];
  if(!slots.length)throw Error('请至少选择一项');
  if(!confirm(`覆盖以下存储项：${slots.map(s=>RECORD_NAMES[s]).join('、')}。文件中未保存的项会删除对应记录。恢复后保持输出暂停，需手动重启。继续？`))return;
  const before=await captureFullBackup(client);if(before.device_id.toLowerCase()!==bundle.device_id.toLowerCase())throw Error('备份不是本板数据');downloadDeviceConfig(before);
  expected=null;const mainCurrent=$('mainSource').value==='current',imuCurrent=$('imuSource').value==='current';
  await restoreFullBackup(client,bundle,{slots,mainCurrent,imuCurrent,onProgress:done=>notice(`已核对：${done.map(s=>RECORD_NAMES[s]).join('、')}；输出保持暂停。`)});
  expected={...before,records:[...before.records]};for(const s of slots)expected.records[s]=bundle.records[s===1&&mainCurrent?0:s===4&&imuCurrent?3:s];
  notice('选中项已写入并逐项读回核对；未选中项将于重启后再次核对。请点击重启，再连接并核对恢复结果。');
});
$('restart').onclick=()=>act(async()=>{if(!confirm('停止并重启设备？不会自动启动输出。请保持供电。'))return;await restartDevice(client);notice('已提交重启；等待开机后重新连接，再点击核对恢复结果。');});
$('verify').onclick=()=>act(async()=>{const actual=await captureFullBackup(client);if(actual.device_id!==expected.device_id)throw Error('连接到了另一块板');for(const s of [1,2,4])if(JSON.stringify(actual.records[s])!==JSON.stringify(expected.records[s]))throw Error(`${RECORD_NAMES[s]}与预期不一致`);
  if(client.last?.pwm_output?.active||client.last?.pwm_output?.register_ticks!==0)throw Error('当前不是零输出状态');notice('重连核对通过：主配置、默认备份、IMU保存记录均与预期一致，当前PWM为0。');});
render();
