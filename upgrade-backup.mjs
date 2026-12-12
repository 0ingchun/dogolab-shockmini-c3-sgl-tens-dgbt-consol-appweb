import {Client} from './serial.mjs';
import {configExport} from './config-file.mjs';
import {readReply} from './model.mjs';
import {captureFullBackup} from './full-backup.mjs';

// Export an actual device readback, never editor defaults or arbitrary raw replies.
export function deviceConfigExport(r){
  r=readReply('BOOST '+JSON.stringify(r));
  if(!r?.ok||r.message!=='status'||!r.components||!r.bridge||!r.system||!r.radio||typeof r.paw?.enabled!=='boolean')throw Error('当前固件未提供完整调参配置，无法导出；请勿把不完整数据当作备份');
  for(const [object,keys] of [[r,['hz','start_pct','end_pct']],[r.system,['battery_empty_adc','battery_full_adc','boot_timeout_s']],[r.radio,['ble_console','tx_power_dbm','alias']]]){
    for(const key of keys)if(object[key]===undefined)throw Error(`设备配置缺少 ${key}，未导出`);
  }
  const data=configExport({boost:{hz:r.hz,first:r.start_pct,last:r.end_pct},bridge:r.bridge,board:r.components,
    system:r.system,radio:r.radio,paw:r.paw.enabled,identity:r,readback:r,connected:true});
  data.source='device_readback';
  data.verification.note='升级前即时读取的当前RAM配置；persistent字段表示设备当时报告的保存状态。不是整片Flash备份，不含独立默认备份、绑定、升级密钥、强度和播放指令。';
  return data;
}

export async function readDeviceConfig(transport){
  const client=new Client({timeout:6000});
  try{const r=await client.connect(transport);return r.backup_supported?await captureFullBackup(client):deviceConfigExport(r);}
  finally{await client.close();}
}

export function downloadDeviceConfig(data){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  try{
    const a=document.createElement('a');a.href=url;
    a.download=`dogolab-c3-${data.format==='dogolab-c3-complete-config'?'complete-config':'config-before-upgrade'}-${data.exported_at.replace(/[:.]/g,'-')}.json`;
    a.click();
  }finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}

export function mountUpgradeBackup(onExport){
  const panel=document.getElementById('upgradeBackup');
  panel.innerHTML='<h2>升级前导出配置</h2><label><input id="backupBeforeUpgrade" type="checkbox" checked> 升级前自动导出当前设备配置（推荐）</label><div class="actions"><button id="exportUpgradeConfig">导出当前设备配置</button></div><p id="backupStatus" class="readout" role="status" aria-live="polite">尚未导出。需要设备正常开机并支持调参协议；请先断开App及其他调参连接。</p><p class="muted">仅发送读取命令，导出当前RAM参数，不保存或清除设备参数，也不启停输出。USB在进入下载模式前导出，蓝牙在预擦除前导出。下载文件仅保存在本机，请确认浏览器已保存；若下载被拦截，请允许下载后重新导出。此文件不含独立默认备份、配对记录或完整Flash，不能恢复绑定。空芯片、救援刷机或不支持读取的旧固件，请明确取消自动导出后再连接；导出失败不会自动跳过。</p>';
  const enabled=panel.querySelector('#backupBeforeUpgrade'),button=panel.querySelector('#exportUpgradeConfig'),status=panel.querySelector('#backupStatus');
  const scope=document.createElement('p');scope.className='muted';scope.textContent='config-34：自动导出完整配置（临时值、保存值、独立默认备份、IMU校准）。旧版仅导出当前RAM主参数，不是完整备份。完整备份可在“完整配置备份与恢复”页选择恢复；不包含绑定或完整Flash。';panel.append(scope);
  // Replace the older partial-export-only note with accurate capability-dependent scope.
  panel.querySelector('p.muted').textContent='仅发送读取命令，不启停输出。USB在进入下载模式前、蓝牙在预擦除前导出。下载文件仅保存在本机，请确认浏览器已保存；导出失败不会自动跳过。空芯片或救援刷机可明确取消自动导出。';
  button.onclick=onExport;
  return {
    get enabled(){return enabled.checked;},
    setDisabled(value){enabled.disabled=value;button.disabled=value;},
    async capture(transport){
      status.textContent='正在读取设备当前配置…';
      try{const data=await readDeviceConfig(transport);downloadDeviceConfig(data);status.textContent=`已读取 ${data.device_identity.firmware}，并发起配置JSON下载；请确认文件已保存。`;return data;}
      catch(error){status.textContent=`导出失败：${error.message}。未继续升级；可排除问题后重试，或明确取消自动导出。`;throw error;}
    }
  };
}
