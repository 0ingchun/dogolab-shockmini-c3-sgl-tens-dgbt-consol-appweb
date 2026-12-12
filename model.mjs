export const FIRMWARE='2026-12-07-bench-serial-bridge-4';
export const CONFIG_V5_FIRMWARE='2026-12-08-full-config-5';
export const CONFIG_V6_FIRMWARE='2026-12-08-full-config-6-ble5-dglab3';
export const CONFIG_V7_FIRMWARE='2026-12-08-full-config-7-ble5-dglab3';
export const CONFIG_V8_BROKEN_FIRMWARE='2026-12-08-full-config-8-ble5-dglab3';
export const CONFIG_V8_FIRMWARE='2026-12-08-full-config-8.1-ble5-dglab3';
export const CONFIG_V9_FIRMWARE='2026-12-08-full-config-9-ble5-dglab3';
export const CONFIG_FIRMWARE='2026-12-08-full-config-10-ble5-dglab3';
export const CONFIG_BENCH_FIRMWARE='2026-12-08-bench-config-10-ble5-dglab3';
export const CONFIG_OTA_FIRMWARE='2026-12-08-full-config-11-ble5-dglab3';
export const CONFIG_OTA_BENCH_FIRMWARE='2026-12-08-bench-config-11-ble5-dglab3';
export const CONFIG_LED_FIRMWARE='2026-12-08-full-config-12-ble5-dglab3';
export const CONFIG_LED_BENCH_FIRMWARE='2026-12-08-bench-config-12-ble5-dglab3';
export const CONFIG_OTA2_FIRMWARE='2026-12-08-full-config-13-ble5-dglab3';
export const CONFIG_OTA2_BENCH_FIRMWARE='2026-12-08-bench-config-13-ble5-dglab3';
export const CONFIG_MAINTENANCE_FIRMWARE='2026-12-08-full-config-14-ble5-dglab3';
export const CONFIG_MAINTENANCE_BENCH_FIRMWARE='2026-12-08-bench-config-14-ble5-dglab3';
import {RELEASE} from './release.mjs';
export const CONFIG_CURRENT_FIRMWARE=RELEASE.production;
export const CONFIG_CURRENT_BENCH_FIRMWARE=RELEASE.bench;
export const WEB_VERSION=RELEASE.webVersion;
export {RELEASE};
function previousReferenceFirmware(info){return info?.protocol===13&&(/^2026-12-11-(full|bench)-config-(19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34)-ble5-dglab3$/.test(info.firmware)||/^2026-12-12-(full|bench)-config-(35|36)-ble5-dglab3$/.test(info.firmware));}
export function supportsConfigReload(info){return compatibility(info).kind==='full'&&info?.config_reload_supported===true;}
export function supportsShutdown(info){return previousReferenceFirmware(info)||(info?.protocol===RELEASE.serialProtocol&&[RELEASE.production,RELEASE.bench].includes(info.firmware));}
export function supportsReferenceBridge(info){return supportsShutdown(info)&&info?.bridge?.reference_profile===1;}
export function supportedFirmwareText(){return `配套正常按键正式版：${RELEASE.production}；按键保持测试版：${RELEASE.bench}。调参协议${RELEASE.serialProtocol}，BLE OTA ${RELEASE.otaProtocol}。兼容已识别config-10–34、config-35/36已有功能。config-37正式启用100ms播放缓冲：首帧延后约100ms，停止/归零/断连清空；长时间断流仍可能欠载，保留约1ms级调度波动。config-36为缓冲测试版；config-35修正实测模式完整帧切换的组相位；config-34增加完整备份/恢复与USB关机诊断；config-33清参保留IMU设置与校准；config-32修正日志交错，config-31修正收帧与超时竞态；config-30调整广播间隔，config-29增加读取节流，config-27修正BLE应答背压。板载IMU调试需config-26及imu_debug_supported=true；放弃临时修改需config-25及config_reload_supported=true；设备关机需config-19；原机实测脉冲组需reference_profile=1。未知版本禁止写入；网页刷新不升级固件。`;}
export function systemProfile(battery_empty_adc=2290,battery_full_adc=2880,boot_timeout_s=300,led_brightness_pct=undefined,led_brightness=undefined,battery_warning_pct=undefined,battery_shutdown_pct=undefined){
  const s={battery_empty_adc:Number(battery_empty_adc),battery_full_adc:Number(battery_full_adc),boot_timeout_s:Number(boot_timeout_s)};
  if(!Object.values(s).every(Number.isInteger)||s.battery_empty_adc<0||s.battery_full_adc>4095||s.battery_empty_adc>=s.battery_full_adc)throw Error('电量校准须为ADC整数：0 ≤ 空电值 < 满电值 ≤ 4095');
  if(s.boot_timeout_s<0||s.boot_timeout_s>86400)throw Error('未连接自动关机时间须为0–86400秒整数，0关闭');
  if(led_brightness_pct!==undefined){
    const n=Number(led_brightness_pct);
    if(typeof led_brightness_pct==='boolean'||led_brightness_pct===null||String(led_brightness_pct).trim()===''||!Number.isInteger(n)||n<0||n>100)throw Error('指示灯亮度须为0–100的整数百分比');
    s.led_brightness_pct=n;
  }
  if(led_brightness!==undefined){
    const n=Number(led_brightness);
    if(led_brightness===null||typeof led_brightness==='boolean'||String(led_brightness).trim()===''||!Number.isInteger(n)||n<0||n>255)throw Error('WS2812亮度须为0–255整数');
    if(led_brightness_pct!==undefined)throw Error('不能混用亮度百分比与原始值');
    s.led_brightness=n;
  }
  if(battery_warning_pct!==undefined||battery_shutdown_pct!==undefined){
    const warning=Number(battery_warning_pct),shutdown=Number(battery_shutdown_pct);
    if([battery_warning_pct,battery_shutdown_pct].some(x=>x===null||typeof x==='boolean'||String(x).trim()==='')||
      !Number.isInteger(warning)||!Number.isInteger(shutdown)||shutdown<0||shutdown>=warning||warning>100)throw Error('电量阈值须为整数：0 ≤ 关机阈值 < 报警阈值 ≤ 100%；关机阈值0表示电量到0%仍会关机');
    s.battery_warning_pct=warning;s.battery_shutdown_pct=shutdown;
  }
  return s;
}
// Largest float32 below 100; the firmware parses percentages as float32.
export const MAX_DUTY_PERCENT=99.99999237060547;
export function frequencyHz(khz){
  const hz=Number(khz)*1000,rounded=Math.round(hz);
  if(!Number.isFinite(hz)||Math.abs(hz-rounded)>1e-7)throw Error('频率最小步进为0.001 kHz（1 Hz）');
  return rounded;
}
export function compatibility(info){
  if(info?.protocol===13&&/^2026-12-12-(full|bench)-config-36-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-36；100ms缓冲是否启用以设备frame_buffer.enabled读回为准'};
  if(info?.protocol===13&&/^2026-12-12-(full|bench)-config-35-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-35；100ms缓冲仅在config-36测试版试验，不更改已保存配置'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-34-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-34；实测模式完整帧组相位修正需config-35'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-33-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-33；完整备份恢复和关机USB诊断需config-34'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-32-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-32；清参保留IMU设置与校准需config-33'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-31-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-31；并发十六进制日志整行输出修正需config-32'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-30-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-30；收帧与超时判断竞态修正需config-31'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-29-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-29；config-30仅调整主机和调参广播间隔，正在实板验证'};
  if(info?.protocol===13&&/^2026-12-11-(full|bench)-config-(27|28)-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-27/28；密集读取发送节流需config-29，广播恢复与调参队列过载断开需config-28'};
  if(previousReferenceFirmware(info))return {kind:'full',text:/-config-26-/.test(info.firmware)?'兼容config-26；BLE低延迟和应答背压修正需config-27':/-config-25-/.test(info.firmware)?'兼容config-25；板载IMU调试需升级config-26':/-config-24-/.test(info.firmware)?'兼容config-24；放弃本次修改需升级config-25':/-config-(22|23)-/.test(info.firmware)?'兼容config-22/23；重连空白帧误判为播放间隙的修正需config-24':'兼容config-19/20/21既有功能；半微秒脉宽精度及重复帧并发修正需config-22'};
  if(info?.protocol===13&&/^2026-12-10-(full|bench)-config-18-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-18已有功能；设备关机需升级config-19'};
  if(!info)return {kind:'unknown',text:'尚未读取设备版本'};
  if(info.protocol===12&&/^2026-12-09-(full|bench)-config-(16|17)-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-16/17：电量阈值与设备重启需升级config-18'};
  if(info.protocol===11&&/^2026-12-09-(full|bench)-config-15-ble5-dglab3$/.test(info.firmware))return {kind:'full',text:'兼容config-15：亮度仍为旧百分比；免密OTA和清除参数需新版固件'};
  if(info.protocol===11&&[CONFIG_MAINTENANCE_FIRMWARE,CONFIG_MAINTENANCE_BENCH_FIRMWARE].includes(info.firmware))return {kind:'full',text:'兼容config-14：支持完整调参与亮度；蓝牙升级需先USB更新到config-16或更新'};
  if(info.protocol===RELEASE.serialProtocol&&[CONFIG_CURRENT_FIRMWARE,CONFIG_CURRENT_BENCH_FIRMWARE].includes(info.firmware))return {kind:'full',text:`版本匹配：${info.firmware===CONFIG_CURRENT_FIRMWARE?'正常按键正式版':'按键保持测试版'}，亮度设置与 BLE OTA ${RELEASE.otaProtocol}`};
  if(info.protocol===11&&[CONFIG_OTA2_FIRMWARE,CONFIG_OTA2_BENCH_FIRMWARE].includes(info.firmware))return {kind:'full',text:`兼容config-13：${info.firmware===CONFIG_OTA2_FIRMWARE?'正常按键正式版':'按键保持测试版'}，支持指示灯亮度；蓝牙升级需先USB更新到config-16或更新`};
  if(info.protocol===11&&[CONFIG_LED_FIRMWARE,CONFIG_LED_BENCH_FIRMWARE].includes(info.firmware))return {kind:'full',text:`版本匹配：${info.firmware===CONFIG_LED_FIRMWARE?'正常按键正式版':'按键保持测试版'}，支持指示灯亮度设置；请USB升级config-16或更新后再使用BLE OTA`};
  if(info.protocol===10&&[CONFIG_OTA_FIRMWARE,CONFIG_OTA_BENCH_FIRMWARE].includes(info.firmware))return {kind:'full',text:`版本匹配：${info.firmware===CONFIG_OTA_FIRMWARE?'正常按键正式版':'按键保持测试版'}，支持 BLE OTA 1 和独立蓝牙调参`};
  if(info.protocol===8&&info.firmware===CONFIG_V8_BROKEN_FIRMWARE)return {kind:'readonly',text:'full-config-8存在PWM初始化错误：仅允许读取/暂停，请升级full-config-8.1'};
  if(info.protocol===10&&[CONFIG_FIRMWARE,CONFIG_BENCH_FIRMWARE].includes(info.firmware))return {kind:'full',text:info.firmware===CONFIG_BENCH_FIRMWARE?'版本匹配：按键保持测试版（忽略按键开关机），支持独立蓝牙调参':'版本匹配：正式版（正常长按开关机），支持独立蓝牙调参'};
  if(info.protocol===9&&info.firmware===CONFIG_V9_FIRMWARE)return {kind:'readonly',text:'协议9使用旧蓝牙入口，仅只读；请升级配套协议10固件'};
  const old={1:LEGACY_FIRMWARE,2:BRIDGE_V2_FIRMWARE,3:BRIDGE_V3_FIRMWARE,4:FIRMWARE,5:CONFIG_V5_FIRMWARE,6:CONFIG_V6_FIRMWARE,7:CONFIG_V7_FIRMWARE,8:CONFIG_V8_FIRMWARE};
  if(old[info.protocol]===info.firmware)return {kind:'readonly',text:'旧版兼容只读：可读取和暂停；自动应用与保存需升级 full-config-10'};
  return {kind:'mismatch',text:`版本不匹配：未验证此固件，禁止写入；请使用配套 ${RELEASE.production} / bench构建`};
}
export const BRIDGE_V3_FIRMWARE='2026-12-07-bench-serial-bridge-3';
export const BRIDGE_V2_FIRMWARE='2026-12-07-bench-serial-bridge-2';
export const LEGACY_FIRMWARE='2026-12-07-bench-serial-boost-1';
// Historical RMT parameter sets, not the earlier alternating-polarity engine.
export const BRIDGE_PRESETS=Object.freeze({
  rmt040:Object.freeze({label:'旧版 RMT 0.4.0',...bridgeProfile(100,500,1,15)}),
  rmt041:Object.freeze({label:'RMT 0.4.1 平方根近似（兼容默认）',...bridgeProfile(150,500,1,7.5)}),
  measured:Object.freeze({label:'原机实测脉冲组（默认平衡160）',...bridgeProfile(150,500,1,7.5,2)}),
  legacy020:Object.freeze({label:'早期 0.2.0 交替复现（10 ms周期时同极性50 Hz）',...bridgeProfile(100,500,1,15,1)})
});
export function bridgeProfile(width100_us,phase_start_us,pair_interval_ms,burst_coefficient,mode=0){
  const p={width100_us:Number(width100_us),phase_start_us:Number(phase_start_us),pair_interval_ms:Number(pair_interval_ms),burst_coefficient:Number(burst_coefficient),mode:Number(mode)};
  if(![0,1,2].includes(p.mode))throw Error('未知H桥驱动模式');
  if(p.mode===2&&(p.width100_us!==150||p.phase_start_us!==500||p.pair_interval_ms!==1||p.burst_coefficient!==7.5))throw Error('原机实测模式固定150 / 500 / 1；数量按实测分界，系数7.5仅为兼容占位');
  if(p.mode===1&&(p.width100_us!==100||p.phase_start_us!==500||p.pair_interval_ms!==1||p.burst_coefficient!==15))throw Error('交替复现模式使用固定历史参数100 / 500 / 1 / 15');
  if(!Number.isInteger(p.width100_us)||p.width100_us<1||p.width100_us>200)throw Error('等级100每相脉宽须为1–200 µs整数');
  if(!Number.isInteger(p.pair_interval_ms)||p.pair_interval_ms<1||p.pair_interval_ms>10)throw Error('脉冲对起点间隔须为1–10 ms整数');
  if(!Number.isInteger(p.phase_start_us)||p.phase_start_us<=p.width100_us||p.phase_start_us+p.width100_us+2>p.pair_interval_ms*1000)throw Error('两相起点间隔必须大于每相脉宽，且相间隔＋脉宽＋2 µs不得超过脉冲对间隔');
  if(!Number.isFinite(p.burst_coefficient)||p.burst_coefficient<0.001||p.burst_coefficient>31)throw Error('脉冲组数系数须为0.001–31');
  return p;
}
export function bridgeCommand(p){bridgeProfile(p.width100_us,p.phase_start_us,p.pair_interval_ms,p.burst_coefficient,p.mode);return `BRIDGESET ${p.width100_us} ${p.phase_start_us} ${p.pair_interval_ms} ${p.burst_coefficient}${p.mode?' '+p.mode:''}`;}
export function bridgePreview(p,level=100,periodMs=100,halfUs=true){
  const scale=p.mode===2&&halfUs?2:1;
  const width=level===0?0:Math.max(1,Math.floor((level*p.width100_us*scale+50)/100))/scale;
  const count=Math.fround(Math.fround(Math.sqrt(Math.fround(periodMs/1000)))*Math.fround(p.burst_coefficient));
  const pairs=p.mode===2?referencePairs(periodMs):Math.min(31,Math.max(1,Math.floor(count)),Math.floor(periodMs/p.pair_interval_ms));
  return {width,deadUs:p.phase_start_us-width,quietUs:p.pair_interval_ms*1000-p.phase_start_us-width,pairs:width?pairs:0};
}
// Adjacent encoded-period boundaries measured on FW12 with default BF160.
// Monotonic interpolation between boundaries, not a recovered vendor formula.
export function referencePairs(periodMs){
  if(!Number.isInteger(periodMs)||periodMs<10||periodMs>1000)return 0;
  return 1+[51,110,230,465,820].filter(t=>periodMs>=t).length;
}
export function components(inductor_uh=0,output_cap_uf=0,input_cap_uf=0){
  const c={inductor_uh:Number(inductor_uh),output_cap_uf:Number(output_cap_uf),input_cap_uf:Number(input_cap_uf)};
  if(!Object.values(c).every(v=>Number.isFinite(v)&&v>=0&&v<=1000000))throw Error('电感、电容记录须为0–1000000；0表示未填写');
  return c;
}
export function bridgeTimeline(p,level=100,periodMs=10,halfUs=true){
  if(!Number.isInteger(level)||level<0||level>100||!Number.isInteger(periodMs)||periodMs<1||periodMs>1000)throw Error('预览等级为0–100，周期为1–1000 ms整数');
  const s=bridgePreview(p,level,periodMs,halfUs),events=[];
  for(let cycle=0;cycle<2;cycle++)for(let index=0;index<s.pairs;index++){
    const t=cycle*periodMs*1000+index*p.pair_interval_ms*1000;
    if(p.mode===1)events.push({start:t,width:s.width,polarity:(cycle*s.pairs+index)%2?1:-1});
    else events.push({start:t,width:s.width,polarity:1},{start:t+p.phase_start_us,width:s.width,polarity:-1});
  }
  return {...s,events,durationUs:periodMs*2000,groupQuietUs:s.pairs?periodMs*1000-((s.pairs-1)*p.pair_interval_ms*1000+(p.mode===1?0:p.phase_start_us)+s.width):periodMs*1000};
}
export function profile(hz,first,last){
  hz=Number(hz);first=Number(first);last=Number(last);
  if(!Number.isInteger(hz)||hz<1000||hz>1000000)throw Error('频率需为1–1000 kHz，换算为Hz后必须是整数');
  if(!Number.isFinite(first)||!Number.isFinite(last)||first<0||last<first||last>=100)throw Error('占空比须满足：0 ≤ A1 ≤ A200 < 100%');
  if(Math.fround(last)>=100)throw Error('该占空比会被芯片参数精度舍入为100%；请填写不大于99.99999237060547%');
  return {hz,first,last};
}
export function resolution(hz){let bits=14;while(bits>1&&hz*2**bits>40000000)bits--;return bits;}
export function sample(p,a){
  const bits=resolution(p.hz),period=2**bits;
  // Firmware stores endpoints as float32, then interpolates in double.
  const first=Math.fround(p.first),last=Math.fround(p.last);
  const requested=a===0?0:first+(last-first)*(a-1)/199;
  const ticks=Math.min(period-1,Math.round(requested*period/100));
  return {requested,ticks,bits,actual:ticks*100/period,onUs:ticks/period*1e6/p.hz};
}
export function setCommand(p){profile(p.hz,p.first,p.last);return `BOOSTSET ${p.hz} ${p.first} ${p.last}`;}
export function readReply(line){
  if(!line.startsWith('BOOST '))return null;
  const r=JSON.parse(line.slice(6));
  const legacy=r.protocol===1&&r.firmware===LEGACY_FIRMWARE;
  const v2=r.protocol===2&&r.firmware===BRIDGE_V2_FIRMWARE;
  const v3=r.protocol===3&&r.firmware===BRIDGE_V3_FIRMWARE;
  const v5=r.protocol===5&&r.firmware===CONFIG_V5_FIRMWARE;
  const v6=r.protocol===6&&r.firmware===CONFIG_V6_FIRMWARE;
  const v7=r.protocol===7&&r.firmware===CONFIG_V7_FIRMWARE;
  const v13=supportsShutdown(r)||(r.protocol===13&&/^2026-12-10-(full|bench)-config-18-ble5-dglab3$/.test(r.firmware));
  const v12=v13||(r.protocol===12&&/^2026-12-09-(full|bench)-config-(16|17)-ble5-dglab3$/.test(r.firmware));
  const v15=r.protocol===11&&/^2026-12-09-(full|bench)-config-15-ble5-dglab3$/.test(r.firmware);
  const v11=v15||(r.protocol===11&&[CONFIG_LED_FIRMWARE,CONFIG_LED_BENCH_FIRMWARE,CONFIG_OTA2_FIRMWARE,CONFIG_OTA2_BENCH_FIRMWARE,CONFIG_MAINTENANCE_FIRMWARE,CONFIG_MAINTENANCE_BENCH_FIRMWARE,CONFIG_CURRENT_FIRMWARE,CONFIG_CURRENT_BENCH_FIRMWARE].includes(r.firmware));
  const v10=v12||v11||(r.protocol===10&&[CONFIG_FIRMWARE,CONFIG_BENCH_FIRMWARE,CONFIG_OTA_FIRMWARE,CONFIG_OTA_BENCH_FIRMWARE].includes(r.firmware));
  const v9=v10||(r.protocol===9&&r.firmware===CONFIG_V9_FIRMWARE);
  if(v10){
    const expected=(v13&&r.firmware.includes('-bench-'))||[CONFIG_BENCH_FIRMWARE,CONFIG_OTA_BENCH_FIRMWARE,CONFIG_LED_BENCH_FIRMWARE,CONFIG_OTA2_BENCH_FIRMWARE,CONFIG_MAINTENANCE_BENCH_FIRMWARE,CONFIG_CURRENT_BENCH_FIRMWARE].includes(r.firmware)||/^2026-12-09-bench-config-(15|16|17)-ble5-dglab3$/.test(r.firmware)?'held_key_bench':'production';
    if(r.build_mode!==expected||!r.debug_ble||!['ready','advertising','connected'].every(k=>typeof r.debug_ble[k]==='boolean')||!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(r.debug_ble.address))throw Error('缺少有效的测试/正式版或独立蓝牙入口读回');
  }
  const v8=v9||(r.protocol===8&&(r.firmware===CONFIG_V8_FIRMWARE||r.firmware===CONFIG_V8_BROKEN_FIRMWARE));
  if(v9){
    if(!r.paw||typeof r.paw.enabled!=='boolean'||typeof r.paw.active!=='boolean')throw Error('缺少内置爪印开关读回');
    if(!r.defaults||typeof r.defaults.available!=='boolean'||typeof r.defaults.matches!=='boolean'||(r.defaults.matches&&!r.defaults.available))throw Error('默认参数备份状态无效');
  }
  if(!legacy&&!v2&&!v3&&!v5&&!v6&&!v7&&!v8&&(r.protocol!==4||r.firmware!==FIRMWARE))throw Error('固件不匹配，请刷入配套串口调参固件');
  if(r.protocol>=4&&typeof r.wait_fresh_frame!=='boolean')throw Error('缺少新帧等待状态');
  if(v5||v6||v7||v8){
    if(r.storage_supported!==true||typeof r.persistent!=='boolean'||typeof r.has_saved!=='boolean'||typeof r.boot_source!=='string'||!r.components||
      !['inductor_uh','output_cap_uf','input_cap_uf'].every(k=>typeof r.components[k]==='number'))throw Error('缺少掉电保存或硬件记录状态');
    components(r.components.inductor_uh,r.components.output_cap_uf,r.components.input_cap_uf);
  }
  if(v6||v7||v8){
    if(!r.system||!['battery_empty_adc','battery_full_adc','boot_timeout_s'].every(k=>typeof r.system[k]==='number'))throw Error('缺少系统设置');
    if(v12&&typeof r.system.led_brightness!=='number')throw Error('缺少0–255亮度读回');
    if(v11&&typeof r.system.led_brightness_pct!=='number')throw Error('缺少指示灯亮度读回');
    if(v13&&(!Number.isInteger(r.system.battery_warning_pct)||!Number.isInteger(r.system.battery_shutdown_pct)))throw Error('缺少低电量阈值读回');
    systemProfile(r.system.battery_empty_adc,r.system.battery_full_adc,r.system.boot_timeout_s,r.system.led_brightness_pct,r.system.led_brightness,r.system.battery_warning_pct,r.system.battery_shutdown_pct);
    if(!r.versions||!['ble_config','ble_stack','dglab_protocol','paw_protocol'].every(k=>typeof r.versions[k]==='string'&&r.versions[k].length>0&&r.versions[k].length<100))throw Error('缺少蓝牙/协议版本字段');
    const t=r.battery;
    if(!t||!['adc_raw','adc_pin_mv','percent','sample_age_ms'].every(k=>Number.isInteger(t[k])&&t[k]>=0)||t.adc_raw>4095||t.adc_pin_mv>65535||t.percent>100||t.sample_age_ms>0xffffffff)throw Error('电量读回无效');
  }
  if(v7||v8){
    for(const key of ['radio','radio_active']){
      const t=r[key];if(!t)throw Error('缺少无线设置');
      radioProfile(t.ble_console,t.tx_power_dbm,t.alias);
    }
    if(r.usb_name_configurable!==false||!(TX_POWERS.includes(r.tx_power_readback_dbm)||r.tx_power_readback_dbm===255))throw Error('无线读回无效');
  }
  if(v8){
    const t=r.pwm_output,period=2**r.bits;
    if(!t||!Number.isInteger(t.register_ticks)||t.register_ticks < -1||t.register_ticks>=period||
      !Number.isFinite(t.register_pct)||Math.abs(t.register_pct-(t.register_ticks<0?-1:t.register_ticks*100/period))>0.00001||
      !Number.isInteger(t.effective_strength)||t.effective_strength<0||t.effective_strength>200||typeof t.active!=='boolean')throw Error('PWM寄存器读回无效');
  }
  if(!legacy){
    if(!r.bridge||!Object.values(r.bridge).every(v=>typeof v==='number'))throw Error('缺少有效的H桥参数');
    if(v2)r.bridge.mode=0;
    else if(!Number.isInteger(r.bridge.mode))throw Error('缺少驱动模式读回');
    bridgeProfile(r.bridge.width100_us,r.bridge.phase_start_us,r.bridge.pair_interval_ms,r.bridge.burst_coefficient,r.bridge.mode);
  }
  if(typeof r.ok!=='boolean'||typeof r.hold!=='boolean'||typeof r.message!=='string')throw Error('设备回复格式不正确');
  if(![r.hz,r.start_pct,r.end_pct].every(Number.isFinite))throw Error('设备数值字段无效');
  profile(r.hz,r.start_pct,r.end_pct);
  if(r.bits!==resolution(r.hz)||!Number.isInteger(r.timer_hz)||r.timer_hz<0||!Number.isInteger(r.fault)||r.fault<0)throw Error('设备读回参数无效');
  for(const [a,key] of [[1,'a1'],[200,'a200']]){
    const expected=sample(profile(r.hz,r.start_pct,r.end_pct),a);
    const ticks=r[`${key}_ticks`],period=2**r.bits;
    // JSON endpoints are rounded to 6 decimals. Permit only a rounding-boundary
    // ambiguity; actual duty must still match the reported integer count.
    const ideal=expected.requested*period/100;
    if(!Number.isInteger(ticks)||ticks<0||ticks>=period||
       (ticks!==expected.ticks&&Math.abs(ticks-ideal)>0.50003)||
       !Number.isFinite(r[`${key}_actual_pct`])||Math.abs(r[`${key}_actual_pct`]-ticks*100/period)>0.00001)throw Error('设备计数与映射不一致');
  }
  if(legacy)delete r.bridge; // Older firmware has no writable bridge capability.
  return r;
}
export const TX_POWERS=Object.freeze([-24,-21,-18,-15,-12,-9,-6,-3,0,3,6,9,12,15,18,20]);
export function radioProfile(ble_console=false,tx_power_dbm=6,alias='DOGOLAB'){
  if(typeof ble_console!=='boolean'||!TX_POWERS.includes(tx_power_dbm))throw Error('蓝牙开关或发射功率档位无效');
  if(typeof alias!=='string'||!alias.length||new TextEncoder().encode(alias).length>24||
    /[^a-zA-Z0-9 ._\-\u0080-\u{10ffff}]/u.test(alias)||/[\u2028\u2029\ud800-\udfff]/u.test(alias))throw Error('别名为1–24个UTF-8字节，支持中文、字母、数字、空格、点、下划线和短横线');
  return {ble_console,tx_power_dbm,alias};
}
export function radioCommand(r){
  radioProfile(r.ble_console,r.tx_power_dbm,r.alias);
  const hex=Array.from(new TextEncoder().encode(r.alias),b=>b.toString(16).padStart(2,'0')).join('');
  return 'RADIOSET '+Number(r.ble_console)+' '+r.tx_power_dbm+' '+hex;
}
export const messages={
  powered_off_restart_required:'设备已关机，但USB或按键仍供电。输出已停止；请点击重启设备，不要反复修改参数。',
  restore_restart_required:'配置恢复已写入存储，输出保持暂停；请明确重启后重新读取核对。',
  imu_debug_active_output_held:'IMU调试期间输出保持暂停，请先在IMU页关闭调试；不会自动恢复刺激输出。',
  saved_config_read_failed_remains_held:'无法读取已保存配置；没有改写存储或默认备份，输出保持暂停。',
  saved_config_apply_failed_remains_held:'已保存配置未能完整应用，输出保持暂停；请检查故障并重新读取，存储未被覆盖。',
  OTA_in_progress_output_held:'蓝牙OTA正在进行，输出保持暂停，不能修改配置或恢复输出。',
  OTA_key_requires_USB_STOP:'OTA密钥只能在USB暂停输出后读取，蓝牙不提供密钥。',
  default_missing_or_invalid:'尚未记录默认参数，或备份校验失败；未恢复，输出保持暂停。',
  default_save_result_remains_held:'默认参数备份写入或读回失败，输出保持暂停；普通保存记录不受此操作覆盖。',
  default_apply_failed_remains_held:'默认参数未完整恢复，输出保持暂停；请检查故障码并重新读取。',
  ble_console_disabled_use_USB:'蓝牙调参未启用。请先通过USB启用并保存，再正常关机开机。',
  save_failed_remains_held:'掉电保存或存储读回失败，输出保持暂停；不要将此操作视为保存成功',
  saved_but_arm_failed:'参数已保存，但输出驱动未能恢复，仍保持暂停；请检查故障码',
  pause_Paw_release_button_and_check_hardware:'请暂停爪印玩法、松开电源键并检查硬件就绪状态；强度和偏置不必归零',
  send_BOOSTSTOP_first:'请先停止并锁定输出',zero_App_strengths_and_stop_Paw_first:'请在App将A/B归零，并停止爪印玩法、清除强度偏置',
  arm_failed:'驱动无法解除锁定，请检查故障码',invalid_command_or_parameters:'设备拒绝参数',invalid_or_overlong_line:'串口命令格式无效',
  configure_result_remains_held:'参数配置未成功，设备仍锁定；请查看读回值和故障码',
  bridge_configure_result_remains_held:'H桥配置未成功，设备仍锁定；请查看读回值和故障码'
};

export const FAULTS=Object.freeze([
  {name:'正常',detail:'输出驱动未报告故障；不等于已测量输出或确认负载连接正常。'},
  {name:'驱动参数无效',detail:'输出驱动配置校验失败。核对参数范围与配套固件。'},
  {name:'PWM初始化或配置失败',detail:'升压PWM定时器、通道或占空比写入失败，输出被停用。full-config-8曾有此软件缺陷，已在8.1修复；不等于升压硬件损坏。'},
  {name:'任务同步失败',detail:'创建驱动互斥锁失败。停止播放，保留启动日志，检查固件与资源占用。'},
  {name:'输出任务创建失败',detail:'系统无法创建输出任务，可能内存或任务资源不足。停止播放并保留启动日志。'},
  {name:'波形帧无效',detail:'收到的强度或波形数据未通过校验。检查发送端协议和波形等级。'},
  {name:'波形帧超时',detail:'超过500 ms没有有效新波形帧，已停止输出。App停止或通信中断时可能出现；不是电极脱落。检查播放和连接，驱动允许时收到新有效帧可恢复。'},
  {name:'H桥脉冲引擎失败',detail:'RMT脉冲生成、发送或完成等待失败，输出停用。停止播放并保留日志，检查固件及资源冲突。'},
  {name:'台架测试时间窗结束',detail:'仅限特定台架测试固件：单次测试时限已到，停止输出。普通正式固件不应触发。'}
]);
export function faultInfo(code){return FAULTS[code]||{name:'未知故障',detail:'此上位机没有该编号的解释。保留完整日志并核对固件版本，不要猜测为电极脱落。'};}
