import {profile,bridgeProfile,components,setCommand,bridgeCommand,compatibility,systemProfile,radioProfile,radioCommand,supportsShutdown,supportsReferenceBridge,supportsConfigReload} from './model.mjs';
export function sameBridge(a,b){return !!b&&['mode','width100_us','phase_start_us','pair_interval_ms'].every(k=>a[k]===b[k])&&Math.abs(a.burst_coefficient-b.burst_coefficient)<1e-5;}
export function sameSystem(a,b){return !!b&&Object.keys(a).every(k=>a[k]===b[k]);}
export function sameConfig(r,p,b,c,s,radio,paw){return r.hz===p.hz&&Math.abs(r.start_pct-p.first)<1e-5&&Math.abs(r.end_pct-p.last)<1e-5&&sameBridge(b,r.bridge)&&r.components&&Object.keys(c).every(k=>Math.abs(c[k]-r.components[k])<=Math.max(1e-5,Math.abs(c[k])*1e-7))&&(!s||sameSystem(s,r.system))&&(!radio||sameSystem(radio,r.radio))&&(paw===undefined||r.paw?.enabled===paw);}
export const saveAll=(client,p,b,c,s=client.last?.system,radio=client.last?.radio,paw=client.last?.paw?.enabled)=>configureAll(client,p,b,c,s,radio,paw,true);
export const applyAll=(client,p,b,c,s=client.last?.system,radio=client.last?.radio,paw=client.last?.paw?.enabled)=>configureAll(client,p,b,c,s,radio,paw,false);
export const recordDefault=(client,p,b,c,s,radio,paw)=>configureAll(client,p,b,c,s,radio,paw,'default');
async function configureAll(client,p,b,c,s,radio,paw,persist){
  // Validate everything before the first command. Never reset the chip on UI errors.
  profile(p.hz,p.first,p.last);bridgeProfile(b.width100_us,b.phase_start_us,b.pair_interval_ms,b.burst_coefficient,b.mode);
  if(b.mode===2&&!supportsReferenceBridge(client.last))throw Error('当前固件没有原机实测脉冲组能力；未发送参数，请升级并重新读取');
  components(c.inductor_uh,c.output_cap_uf,c.input_cap_uf);
  if(compatibility(client.last).kind!=='full')throw Error('请先刷入正式调参固件 full-config-10；旧版仅支持读取和暂停');
  if(typeof paw!=='boolean')throw Error('缺少内置爪印设置，未发送');
  if(!s)throw Error('缺少系统设置，未发送');
  s=systemProfile(s.battery_empty_adc,s.battery_full_adc,s.boot_timeout_s,s.led_brightness_pct,s.led_brightness,s.battery_warning_pct,s.battery_shutdown_pct);
  if(client.last.protocol>=13&&s.battery_warning_pct===undefined)throw Error('缺少低电量阈值，未发送');
  if(client.last.protocol<13&&s.battery_warning_pct!==undefined)throw Error('当前固件不支持可调电量阈值');
  if(client.last.protocol>=12&&s.led_brightness===undefined)throw Error('缺少0–255亮度设置');
  if(client.last.protocol<12&&s.led_brightness!==undefined)throw Error('旧固件不支持0–255亮度');
  if(client.last.protocol===11&&s.led_brightness_pct===undefined)throw Error('缺少指示灯亮度，未发送');
  if(client.last.protocol<11&&s.led_brightness_pct!==undefined)throw Error('当前固件不支持亮度设置，未发送');
  if(!radio)throw Error('缺少无线设置，未发送');
  radio=radioProfile(radio.ble_console,radio.tx_power_dbm,radio.alias);
  let paused=false;
  try{
    const stop=await client.request('BOOSTSTOP');paused=true;
    if(!stop.hold)throw Error('设备未确认暂停，未发送参数');
    await client.request(setCommand(p));
    await client.request(bridgeCommand(b));
    await client.request(`BOARDSET ${c.inductor_uh} ${c.output_cap_uf} ${c.input_cap_uf}`);
    await client.request(`SYSTEMSET ${s.battery_empty_adc} ${s.battery_full_adc} ${s.boot_timeout_s}${s.led_brightness!==undefined?' '+s.led_brightness:s.led_brightness_pct===undefined?'':' '+s.led_brightness_pct}${s.battery_warning_pct===undefined?'':` ${s.battery_warning_pct} ${s.battery_shutdown_pct}`}`);
    await client.request(radioCommand(radio));
    await client.request(`PAWSET ${Number(paw)}`);
    const staged=await client.request('BOOST?');
    if(!staged.hold||!sameConfig(staged,p,b,c,s,radio,paw))throw Error('暂存读回不一致，未保存，输出保持暂停');
    if(persist==='default'){
      const baseline=await client.request('DEFAULTSAVE');
      if(!baseline.hold||!baseline.defaults?.available||!baseline.defaults.matches||!sameConfig(baseline,p,b,c,s,radio,paw))throw Error('默认参数备份未通过读回核对，输出保持暂停');
    }
    const saved=await client.request(persist===true?'CONFIGSAVE':'BOOSTRUN');
    if(saved.hold||(persist===true&&!saved.persistent)||!sameConfig(saved,p,b,c,s,radio,paw))throw Error('应答未确认配置一致或恢复输出');
    const final=await client.request('BOOST?');
    if(final.hold||(persist===true&&!final.persistent)||!sameConfig(final,p,b,c,s,radio,paw)||(persist==='default'&&(!final.defaults?.available||!final.defaults.matches)))throw Error('应用或保存后读回不一致');
    return final;
  }catch(e){
    if(paused&&client.connected)try{await client.request('BOOSTSTOP');}catch{}
    throw e;
  }
}

export async function restoreDefault(client){
  if(compatibility(client.last).kind!=='full'||!client.last.defaults?.available)throw Error('需要配套固件并先记录默认参数');
  try{
    const stop=await client.request('BOOSTSTOP');if(!stop.hold)throw Error('设备未确认暂停');
    const restored=await client.request('DEFAULTLOAD');
    if(!restored.hold||!restored.defaults?.matches)throw Error('恢复默认参数未通过核对');
    const resumed=await client.request('BOOSTRUN');
    if(resumed.hold||!resumed.defaults?.matches)throw Error('恢复参数后解除暂停失败');
    const final=await client.request('BOOST?');
    if(final.hold||!final.defaults?.matches||!sameConfig(final,profile(restored.hz,restored.start_pct,restored.end_pct),restored.bridge,restored.components,restored.system,restored.radio,restored.paw.enabled))throw Error('恢复后读回不一致');
    return final;
  }catch(e){if(client.connected)try{await client.request('BOOSTSTOP');}catch{}throw e;}
}

export async function clearParameters(client){
  if(client.last?.protocol<12||compatibility(client.last).kind!=='full')throw Error('清除参数需要配套config-16或更新固件');
  const stopped=await client.request('BOOSTSTOP');
  if(!stopped.hold)throw Error('未确认暂停，未清除');
  const cleared=await client.request('CONFIGCLEAR');
  if(!cleared.hold||cleared.has_saved||cleared.defaults?.available)throw Error('清除未通过核对');
  const readback=await client.request('BOOST?');
  if(!readback.hold||readback.has_saved||readback.defaults?.available)throw Error('清除后的读回不一致');
  return readback;
}

export async function discardChanges(client){
  if(!supportsConfigReload(client.last))throw Error('放弃本次修改需要config-25及恢复已保存参数能力；未发送任何命令');
  // Read current hold state before STOP. A deliberate pause must remain paused.
  const before=await client.request('BOOST?');
  if(!supportsConfigReload(before)||typeof before.hold!=='boolean')throw Error('设备未确认恢复能力或输出状态');
  try{
    const stopped=await client.request('BOOSTSTOP');
    if(!stopped.hold)throw Error('未确认暂停，未恢复参数');
    const restored=await client.request('CONFIGLOAD');
    const saved=restored.has_saved===true;
    if(!restored.ok||!restored.hold||typeof restored.has_saved!=='boolean'||
      restored.message!==(saved?'saved_config_loaded_RAM_remains_held':'factory_config_loaded_RAM_remains_held')||
      (saved&&!restored.persistent)||restored.defaults?.available!==before.defaults?.available)throw Error('恢复参数应答未通过核对，输出保持暂停');
    const p=profile(restored.hz,restored.start_pct,restored.end_pct);
    const check=r=>r.has_saved===restored.has_saved&&(!saved||r.persistent)&&r.defaults?.available===before.defaults?.available&&
      sameConfig(r,p,restored.bridge,restored.components,restored.system,restored.radio,restored.paw.enabled);
    const staged=await client.request('BOOST?');
    if(!staged.hold||!check(staged))throw Error('恢复参数读回不一致，输出保持暂停');
    if(!before.hold){const resumed=await client.request('BOOSTRUN');if(resumed.hold||!check(resumed))throw Error('恢复参数后解除暂停未通过核对');}
    const final=await client.request('BOOST?');
    if(final.hold!==before.hold||!check(final))throw Error('恢复后的最终状态不一致');
    return final;
  }catch(e){if(client.connected)try{await client.request('BOOSTSTOP');}catch{}throw e;}
}

export async function restartDevice(client){
  if(client.last?.protocol<13||compatibility(client.last).kind!=='full')throw Error('重启功能需要config-18或更新配套固件');
  const stopped=await client.request('BOOSTSTOP');if(!stopped.hold)throw Error('设备未确认停止，未重启');
  const reply=await client.request('DEVICERESTART');
  if(!reply.hold||reply.message!=='device_restart_scheduled')throw Error('设备未确认重启');
  await client.close();return reply;
}

export async function shutdownDevice(client){
  if(!supportsShutdown(client?.last))throw Error('关机需要配套config-19或更新固件');
  const stopped=await client.request('BOOSTSTOP');
  if(!stopped.hold)throw Error('设备未确认停止，未关机');
  const reply=await client.request('DEVICESHUTDOWN');
  if(!reply.ok||!reply.hold||reply.message!=='device_shutdown_scheduled')throw Error('设备未确认关机');
  await client.close();return reply;
}
