import {profile,sample,resolution,bridgeProfile,bridgeTimeline,components,BRIDGE_PRESETS,WEB_VERSION,CONFIG_FIRMWARE,compatibility,frequencyHz,systemProfile,radioProfile,TX_POWERS} from './model.mjs';
import {saveAll,applyAll,recordDefault,restoreDefault,clearParameters,restartDevice,shutdownDevice,discardChanges,sameBridge,sameConfig} from './save.mjs';
import {supportsShutdown,supportedFirmwareText,supportsReferenceBridge,supportsConfigReload} from './model.mjs';
import {FAULTS,faultInfo} from './model.mjs';
import {Usb,Ble,Client} from './serial.mjs';
import {mountSliders,bindWheel} from './sliders.mjs';
import {DEFAULT_UNITS,unitScale,toBase,fromBase,convertUnit,configExport} from './config-file.mjs';
import {RELEASE} from './release.mjs';
import {BOOST_PRESETS} from './boost-presets.mjs';
const $=id=>document.getElementById(id);
let client=null,state=null,busy=false,records=[],bridgeMode=0,transportKind='USB';
let observedIdentity=null,autoTimer=null,autoMessage='连接后修改有效参数会自动应用，不会自动保存。';
let sliders,composing=false;
const displayNumber=n=>Number(Number(n).toPrecision(7));
let renderFrame=0,logFrame=0,actionEpoch=0,stopping=false;
let lastPreviewKey='',lastBridgeKey='';
let focusIntent=0;
// Disabled editors lose focus while a real (non-instant) reply is pending.
// Restore only an automatic edit's focus, never after another user focus choice.
window.addEventListener('pointerdown',()=>{++focusIntent;},true);
window.addEventListener('focusin',()=>{++focusIntent;},true);
function scheduleRender(){if(!renderFrame)renderFrame=requestAnimationFrame(()=>{renderFrame=0;render();});}
function cancelAuto(message){clearTimeout(autoTimer);autoTimer=null;if(message)autoMessage=message;}
function confirmAction(text){
  cancelAuto();
  if(confirm(text))return true;
  autoMessage='操作已取消，待执行的自动应用也已取消；编辑区内容保留。再次修改或点击保存才会应用。';
  notice(autoMessage);render();return false;
}
function queueApply(){
  cancelAuto();
  if(state?.power?.off||state?.restore_pending){autoMessage='设备已关机或恢复配置待生效；请明确重启后再调参。';render();return;}
  if(composing||document.activeElement===$('boardAlias')){autoMessage='正在编辑别名；离开输入框后自动应用，不保存。';render();return;}
  if(sliders?.dragging){autoMessage='拖动中仅更新预览；松开后自动应用RAM，不保存。';render();return;}
  if(!client?.connected||compatibility(state).kind!=='full'){
    autoMessage='离线或版本不匹配：仅修改预览，没有写入设备。';render();return;
  }
  try{edit();editBridge();editComponents();editSystem();editRadio();}catch(e){autoMessage=`尚未应用：${e.message}`;render();return;}
  autoMessage='等待输入结束… 0.8秒后自动应用到RAM，不写入掉电存储。';render();
  autoTimer=setTimeout(()=>{
    autoTimer=null;
    if(busy||composing||document.activeElement===$('boardAlias')||!client?.connected||compatibility(state).kind!=='full')return;
    act(async()=>{
      const p=edit(),b=editBridge(),c=editComponents(),s=editSystem(),radio=editRadio();
      if(sameConfig(state,p,b,c,s,radio,editPaw())){autoMessage=state.persistent?'参数未变化，当前值已保存。':'参数未变化，当前值仅在RAM。';return;}
      autoMessage='正在自动应用RAM参数…';render();
      const r=await applyAll(client,p,b,c,s,radio,editPaw());fill(r);
      autoMessage=r.persistent?'已自动应用；参数与原保存值一致。':'已自动应用到RAM，尚未保存；掉电后恢复上次保存值。';
      notice('参数已自动应用并读回核对，未写入掉电存储。已允许App新波形按新参数输出。');
    },true);
  },800);
}
const fields=['frequency','first','last'];
const bridgeFields=['width100','phaseStart','pairInterval','burstCoefficient'];
const componentFields=['inductor','outputCap','inputCap'];
const radioFields=['boardAlias','bleConsole','txPower','pawEnabled'];
function editPaw(){return $('pawEnabled').value==='1';}
function editRadio(){return radioProfile($('bleConsole').value==='1',Number($('txPower').value),$('boardAlias').value);}
const systemFields=['batteryEmpty','batteryFull','bootTimeout'];
const thresholdFields=['batteryWarning','batteryShutdown'];
function editSystem(){for(const id of systemFields)if(!$(id).value.trim())throw Error('请填写完整电量校准和关机时间参数');return systemProfile(...systemFields.map(id=>$(id).value),state?.protocol===11?$('ledBrightness').value:undefined,!state||state.protocol>=12?$('ledBrightness').value:undefined,!state||state.protocol>=13?$('batteryWarning').value:undefined,!state||state.protocol>=13?$('batteryShutdown').value:undefined);}
const componentUnits={...DEFAULT_UNITS};
function editComponents(){return components(...componentFields.map(id=>toBase(id,$(id).value,componentUnits[id])));}
function renderComponentUnits(){
  for(const id of componentFields){
    const unit=componentUnits[id],baseUnit=DEFAULT_UNITS[id];
    $(id+'Unit').disabled=$(id).disabled;$(id).max=String(1000000/unitScale(id,unit));
    try{
      const base=toBase(id,$(id).value,unit),other=id==='inductor'?'mH':'nF';
      $(id+'Equivalent').textContent=base===0?'0：未填写':`${base} ${baseUnit==='uH'?'µH':'µF'} = ${fromBase(id,base,other)} ${other}`;
    }catch(e){$(id+'Equivalent').textContent=e.message;}
  }
}
function editBridge(){for(const id of bridgeFields)if(!$(id).value.trim())throw Error('请填写完整H桥参数');return bridgeProfile(...bridgeFields.map(id=>$(id).value),bridgeMode);}
function log(direction,value){
  records.push({time:new Date().toISOString(),direction,value});if(records.length>1000)records.shift();
  if(!logFrame)logFrame=requestAnimationFrame(()=>{
    logFrame=0;const el=$('log'),atBottom=el.scrollHeight-el.scrollTop-el.clientHeight<32;
    el.textContent=records.map(r=>`${r.time.slice(11,23)} ${r.direction} ${r.value}`).join('\n');
    if(atBottom)el.scrollTop=el.scrollHeight;
  });
}
function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function edit(){for(const id of fields)if(!$(id).value.trim())throw Error('请填写完整参数');return profile(frequencyHz($('frequency').value),$('first').value,$('last').value);}
function render(){
  const ready=!!client?.connected&&!!state;
  const debug=ready?state.debug_ble:null;
  $('debugBleStatus').textContent=debug?`调参入口：${state.radio_active.alias} · ${debug.address}\n${debug.connected?'已连接':debug.advertising?'正在广播':debug.ready?'已配置、未广播':'未启用/初始化未完成'} · ${state.build_mode==='held_key_bench'?'按键保持测试版':'正常按键正式版'}`:'独立调参入口：尚未读取（需要协议10固件）';
  $('connect').disabled=busy||!!client?.connected;
  $('connectBle').disabled=busy||!!client?.connected;
  $('query').disabled=busy||!ready;
  $('stop').disabled=!ready||stopping;
  $('disconnect').disabled=!client?.connected;
  $('disconnect').textContent=busy?'取消操作并断开':'断开';
  $('saveAll').disabled=busy||!ready||compatibility(state).kind!=='full';
  if(state?.power?.off||state?.restore_pending)$('saveAll').disabled=true;
  $('discardChanges').disabled=$('saveAll').disabled||!supportsConfigReload(state);
  $('discardHint').textContent=!ready?'放弃本次修改需要连接config-25或更新配套固件。':!supportsConfigReload(state)?'当前固件不支持放弃临时参数；需升级config-25。读取全部参数只能读取当前RAM，不能撤销。':'放弃本次修改：恢复上次保存的开机配置；没有保存记录时恢复出厂值。不重启、不写存储、不动默认备份。无线和爪印运行设置仍遵循下次开机生效规则。';
  $('recordDefault').disabled=$('saveAll').disabled;
  $('restoreDefault').disabled=$('saveAll').disabled||!state?.defaults?.available;
  $('clearParameters').disabled=$('saveAll').disabled||state?.protocol<12;
  $('restartDevice').disabled=busy||!ready||compatibility(state).kind!=='full'||state?.protocol<13;
  $('shutdownDevice').disabled=$('saveAll').disabled||!supportsShutdown(state);
  const reason={'startup connection timeout':'开机后未连接超时','console shutdown':'上位机关机','long press':'长按关机','low battery for 10 seconds':'低电量持续10秒'}[state?.power?.reason]||state?.power?.reason;
  $('powerStatus').textContent=state?.power?.off?`设备已关机：${reason}。USB或按键仍在供电，输出保持停止。USB诊断仍可用，点击“重启设备”才能重新工作。`:state?.power?`设备运行中；${state.power.usb_seen?'已识别USB命令，本次开机不再触发未连接自动关机。':'尚未识别USB调参命令。'}`:'';
  if(state?.restore_pending&&!state?.power?.off)$('powerStatus').textContent='配置恢复已写入存储，输出保持暂停。请明确重启并重新读取核对，不能继续自动调参。';
  for(const id of thresholdFields)$(id).disabled=busy||(ready&&state.protocol<13);
  $('thresholdSupport').textContent=ready&&state.protocol<13?'该固件不支持可调阈值，请升级config-18。':'报警默认15%；关机默认1%，连续低于或等于关机阈值10秒后关机。';
  $('defaultState').textContent=!ready?'默认参数备份：尚未读取':!state.defaults?'旧固件未提供独立默认参数备份':!state.defaults.available?'尚未记录默认参数。建议先记录一份，再开始调参。':state.defaults.matches?'默认参数已备份；设备当前参数与备份一致。':'默认参数已备份；设备当前参数与备份不同，可恢复。';
  $('exportConfig').disabled=busy;
  for(const id of componentFields)$(id).disabled=busy||(ready&&state.protocol<5);
  for(const id of radioFields)$(id).disabled=busy||(ready&&state.protocol<7);
  $('pawEnabled').disabled=busy||(ready&&state.protocol<9);
  for(const id of systemFields)$(id).disabled=busy||(ready&&state.protocol<6);
  $('ledBrightness').disabled=busy||(ready&&state.protocol<11);
  $('ledBrightnessRange').disabled=$('ledBrightness').disabled;
  const legacyLed=ready&&state.protocol===11;
  $('ledBrightness').dataset.legacy=String(legacyLed);
  $('ledLabel').textContent=legacyLed?'旧固件亮度（百分比，100%≈新版24/255）':'WS2812全局亮度（0关闭，255最大）';
  $('ledUnit').textContent=legacyLed?'%（旧版）':'/ 255';
  $('ledSupport').textContent=!ready?'尚未读取':state.protocol>=12?'已支持 0–255':legacyLed?'旧版百分比，升级后支持0–255':'当前固件不支持';
  $('systemSupport').textContent=!ready?'尚未读取':state.protocol>=6?'当前固件已支持':'当前固件不支持';
  $('ledDevice').textContent=ready&&state.protocol>=12?`设备读回：${state.system.led_brightness} / 255；出厂值24。0关闭全部指示灯。`:legacyLed?`旧固件读回：${state.system.led_brightness_pct}%；100%相当于新版24/255。升级会保留近似亮度。`:'0–255，出厂24；需配套新版固件，网页不会自行升级设备。';
  for(const id of fields)$(id).disabled=busy;
  for(const id of bridgeFields)$(id).disabled=busy||bridgeMode!==0;
  document.querySelectorAll('[data-bridge-preset]').forEach(b=>b.disabled=busy);
  $('bridgeMeasured').disabled=busy||(ready&&!supportsReferenceBridge(state));
  document.querySelectorAll('[data-frequency],[data-boost-preset]').forEach(b=>b.disabled=busy);
  $('link').textContent=ready?transportKind+'已连接':busy?'处理中…':'未连接';
  $('hold').textContent=!ready?'未知':state.hold?'输出已锁定':state.wait_fresh_frame?'等待App新波形':'由App控制';
  $('autoStatus').textContent=autoMessage;
  $('webVersion').textContent=`dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb ${WEB_VERSION}`;$('footerVersion').textContent=`dogolab-shockmini-c3-sgl-tens-dgbt-consol-appweb ${WEB_VERSION}`;
  $('firmwareVersion').textContent=observedIdentity?`${observedIdentity.firmware} · 协议${observedIdentity.protocol}`:'尚未读取';
  const compatible=compatibility(observedIdentity);
  $('compatibility').textContent=compatible.text+(observedIdentity&&!ready?'（当前未连接或回复未通过校验；仅显示上次自报版本）':'');
  $('compatibility').dataset.kind=compatible.kind;
  $('expectedVersion').textContent=supportedFirmwareText();
  const v=ready?state.versions:null;
  $('protocolVersions').textContent=v?`BLE配置 ${v.ble_config} · ${v.ble_stack}\nDG-LAB协议 ${v.dglab_protocol} · 爪印协议 ${v.paw_protocol}`:'蓝牙与DG-LAB协议版本：尚未读取或旧固件未上报。';
  $('resumeHint').textContent=ready&&compatibility(state).kind!=='full'?'旧版固件只开放读取和暂停，不能自动应用或保存。':'修改后自动应用RAM；“保存”写开机配置，“记录为默认参数”写独立备份。恢复默认会恢复到RAM并解除暂停，允许App后续新波形输出，但不会自动保存；需掉电保留请点击“保存”。爪印玩法须先暂停。';
  $('actualHz').textContent=ready?`请求 ${(state.hz/1000).toFixed(3)} kHz / 定时器 ${(state.timer_hz/1000).toFixed(3)} kHz（非示波器实测）`:'—';
  $('bits').textContent=ready?`${state.bits} bit`:'—';$('fault').textContent=ready?`${state.fault} · ${faultInfo(state.fault).name}`:'—';
  $('faultDetail').textContent=ready?faultInfo(state.fault).detail:'连接后显示当前故障的中文解释；下方可展开全部故障码。';
  $('device').textContent=ready?`A1：${state.a1_actual_pct.toFixed(4)}%（${state.a1_ticks}计数）\nA200：${state.a200_actual_pct.toFixed(4)}%（${state.a200_ticks}计数）\n请求频率：${state.hz} Hz · ${state.firmware}`:'尚无有效设备读回；上次状态不能代表当前输出。';
  const pwm=ready?state.pwm_output:null;
  $('pwmDevice').textContent=pwm?(pwm.register_ticks<0?'PWM寄存器暂不可读。':`当前寄存器：${pwm.register_ticks}/${2**state.bits} = ${pwm.register_pct.toFixed(6)}%\n驱动有效强度 A=${pwm.effective_strength}；驱动状态：${pwm.active?'活动':'非活动'}。这是最近读取的寄存器配置，不是示波器实测。`):'尚无PWM寄存器读回。A1/A200仅是映射计算值，不代表当前正在输出；协议8开始提供寄存器值。';
  $('bridgeSupport').textContent=!ready?'图示可离线预览；连接只读取当前参数。':compatibility(state).kind==='full'?'匹配固件：编辑后自动应用RAM；顶部“保存”才写入开机配置。':'旧版固件：仅可读取已有参数；自动应用和保存需升级正式调参固件。';
  const b=ready?state.bridge:null;
  $('bridgeDevice').textContent=b?`设备读回：每相 ${b.width100_us} µs（等级100），两相起点相隔 ${b.phase_start_us} µs\n脉冲对起点间隔 ${b.pair_interval_ms} ms，组数系数 ${b.burst_coefficient} · ${state.persistent?'已掉电保存':'未掉电保存'}`:'尚无有效H桥读回；预览不会写入硬件。';
  if(b?.mode===1)$('bridgeDevice').textContent='设备读回：早期交替复现模式，100 µs单极性脉冲、逐脉冲换向、组数系数15、组内最小间隔1 ms。相起点500 µs参数在本模式不用于生成另一相；不是固定50 Hz。';
  if(b?.mode===2)$('bridgeDevice').textContent=`设备读回：原机实测脉冲组，150 µs / 相起点500 µs / 对间隔1 ms；数量使用实测分界，系数7.5不参与计算。${state.persistent?'已掉电保存':'未掉电保存'}。`;
  $('storageState').textContent=!ready?'尚未读回':state.protocol<5?'旧版不支持':state.persistent?'设备当前配置已保存':state.has_saved?'当前RAM配置未保存':'尚未保存过';
  const c=ready?state.components:null;
  $('componentDevice').textContent=c?`设备读回：L ${displayNumber(c.inductor_uh)||'未填写'} µH · Cout ${displayNumber(c.output_cap_uf)||'未填写'} µF · Cin ${displayNumber(c.input_cap_uf)||'未填写'} µF\n本次开机来源：${state.boot_source==='saved'?'已保存配置':state.boot_source==='defaults'?'固件默认值':'记录无效，使用默认值'}`:'尚无设备元件记录；0表示未填写。';
  preview();
  previewBridge();
  sliders?.sync();
  renderComponentUnits();
  const radio=ready?state.radio:null,active=ready?state.radio_active:null;
  $('radioDevice').textContent=radio?('板子别名：'+radio.alias+'\n下次开机配置：BLE调参'+(radio.ble_console?'开':'关')+'，功率 '+radio.tx_power_dbm+' dBm\n本次开机：BLE调参'+(active.ble_console?'开':'关')+'，请求 '+active.tx_power_dbm+' dBm；控制器读回 '+(state.tx_power_readback_dbm===255?'失败':state.tx_power_readback_dbm+' dBm')):'尚无无线配置读回。';
  $('aliasBytes').textContent=new TextEncoder().encode($('boardAlias').value).length+' / 24 UTF-8字节';
  $('pawDevice').textContent=ready&&state.paw?`内置爪印：本次开机${state.paw.active?'启用':'关闭'}；待保存/下次开机设置${state.paw.enabled?'启用':'关闭'}。${state.paw.enabled!==state.paw.active?'需保存并重新开机生效。':''}`:'内置爪印开关尚未读回。';
  const s=ready?state.system:null,t=ready?state.battery:null;
  $('systemDevice').textContent=s?`设备读回：0% ADC=${s.battery_empty_adc}；100% ADC=${s.battery_full_adc}；未连接关机=${s.boot_timeout_s===0?'关闭':s.boot_timeout_s+' 秒'}`:'系统设置尚未读回；编辑框为草稿，连接后显示支持情况。';
  let calculated='校准参数无效';
  try{const v=editSystem();if(t)calculated=Math.max(0,Math.min(100,Math.floor((t.adc_raw-v.battery_empty_adc)*100/(v.battery_full_adc-v.battery_empty_adc))))+'%';}catch{}
  $('batteryTelemetry').textContent=t?`当前编辑校准计算：${calculated}（使用最近ADC采样）\n最近采样：ADC ${t.adc_raw}；GPIO0电压 ${t.adc_pin_mv} mV；电量 ${t.percent}%\n回复时样本年龄 ${t.sample_age_ms} ms（非实时刷新；用“读取全部参数”更新）`:'尚无电量采样。GPIO0毫伏不是电池端电压。';
}
function previewBridge(){
  const key=JSON.stringify([bridgeMode,...[...bridgeFields,'previewPeriod','previewLevel','detailZoom'].map(id=>$(id).value),state?.firmware,state?.bridge,$('overviewChart').clientWidth,$('bridgeChart').parentElement.clientWidth]);
  if(key===lastBridgeKey)return;lastBridgeKey=key;
  try{
    if(!$('previewPeriod').value||!$('previewLevel').value)throw Error('请填写预览周期和等级');
    const p=editBridge(),period=Number($('previewPeriod').value),level=Number($('previewLevel').value);
    const halfUs=!state||Number(state.firmware?.match(/config-(\d+)/)?.[1])>=22;
    const s=bridgeTimeline(p,level,period,halfUs);
    const ns='http://www.w3.org/2000/svg';
    const svg=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);if(text!==undefined)el.textContent=text;return el;};
    const overviewWidth=Math.max(300,$('overviewChart').clientWidth),overviewSpan=overviewWidth-100;
    $('overviewChart').setAttribute('viewBox',`0 0 ${overviewWidth} 155`);
    $('overviewPulses').replaceChildren(...s.events.map(e=>svg('rect',{x:55+overviewSpan*e.start/s.durationUs,y:e.polarity>0?20:70,width:Math.max(1,overviewSpan*e.width/s.durationUs),height:22,fill:e.polarity>0?'#79ebc1':'#ffbf7e'})));
    $('overviewAxis').replaceChildren(...[0,1,2].flatMap(i=>[svg('path',{d:`M${55+overviewSpan*i/2} 10 V115`,stroke:'#3b5167','stroke-dasharray':'4 4'}),svg('text',{x:55+overviewSpan*i/2,y:140,'text-anchor':i===2?'end':'start'},`${i*period} ms`)]));
    const zoom=Number($('detailZoom').value),width=Math.max(300,$('bridgeChart').parentElement.clientWidth)*zoom,start=55,span=width-100,endUs=p.pair_interval_ms*1000,scale=span/endUs;
    $('bridgeChart').setAttribute('viewBox',`0 0 ${width} 150`);$('bridgeChart').style.width=`${width}px`;
    const trace=(delay,y,active)=>active&&s.width&&s.pairs?`M${start} ${y+22} H${start+delay*scale} V${y} H${start+(delay+s.width)*scale} V${y+22} H${start+span}`:`M${start} ${y+22} H${start+span}`;
    $('positivePhase').setAttribute('d',trace(0,20,p.mode!==1));$('negativePhase').setAttribute('d',trace(p.mode===1?0:p.phase_start_us,70,true));
    $('pairEnd').setAttribute('x',width-200);$('pairEnd').textContent=`${p.pair_interval_ms} ms（时隙边界）`;
    $('detailCaption').textContent=p.mode===1?'细节为第一个负相脉冲；下一个计划脉冲换为正相。两相起点间隔字段在此模式无效，不会画出不存在的另一相。':'细节为一个完整脉冲对时隙；正负相之间及尾部均为关闭状态。放大后可左右滚动。';
    $('bridgePreview').textContent=`假设周期 ${period} ms、等级 ${level}：每周期 ${s.pairs} ${p.mode===1?'个单相脉冲':'对脉冲'}，每相宽 ${s.width} µs。\n${p.mode===1?'相间隔500 µs不生效；逐个脉冲换向。':`相起点间隔 ${p.phase_start_us} µs；两相间关闭 ${s.deadUs} µs；对内尾部关闭 ${s.quietUs} µs。`}\n组内起点间隔 ${p.pair_interval_ms} ms；组末到下一周期关闭 ${s.groupQuietUs} µs。数量系数 ${p.burst_coefficient} 已反映在总览中（取整、最多31并受周期容量限制）。`;
    $('bridgeDirty').textContent=!state?.bridge?'未应用预览':sameBridge(p,state.bridge)?'与设备一致':'编辑未应用';
    const preset=Object.values(BRIDGE_PRESETS).find(b=>sameBridge(p,b));
    $('bridgePresetName').textContent=`编辑区参数：${preset?.label||'自定义'}。两套RMT预设均为周期内完整双相；选择后会自动应用RAM，不掉电保存。`;
    if(p.mode===2){
      $('bridgePreview').textContent=`假设周期 ${period} ms、等级 ${level}：每周期 ${s.pairs} 对；每相宽 ${s.width} µs，相起点500 µs，对起点1 ms。数量使用原机实测分界，不使用平方根系数。\n零等级不输出；组末到下一周期关闭 ${s.groupQuietUs} µs。`;
      $('bridgePresetName').textContent='原机实测模式：默认平衡160/160/0/0、已测周期编码分界；不是官方完整算法，不保证其他平衡设置相同。固定时序字段不可编辑；选择平方根近似预设可返回自定义。选择后自动应用RAM，不保存。';
    }
    if(p.mode===1){
      if(period===10&&s.pairs===1)$('bridgePreview').textContent+='\n此例同极性周期20 ms（50 Hz），不是固定50 Hz。';
      $('bridgePresetName').textContent=`编辑区参数：${preset.label}。固定历史参数，仅复现极性交替与50 Hz现象，不恢复旧软件延时、Boost映射或旧固件全部行为。点击任一RMT预设可返回完整双相。`;
    }
  }catch(e){$('bridgePreview').textContent=e.message;$('bridgeDirty').textContent='参数无效';$('bridgePresetName').textContent='编辑区参数无效，未匹配预设。';$('positivePhase').setAttribute('d','');$('negativePhase').setAttribute('d','');$('overviewPulses').replaceChildren();$('overviewAxis').replaceChildren();}
}
function preview(){
  const key=JSON.stringify([...fields.map(id=>$(id).value),$('strength').value,state?.hz,state?.start_pct,state?.end_pct]);
  if(key===lastPreviewKey)return;lastPreviewKey=key;
  try{
    const p=edit(),a=Number($('strength').value),s=sample(p,a),bits=resolution(p.hz);
    const path=key=>Array.from({length:200},(_,i)=>`${i?'L':'M'}${45+i*515/199},${225-sample(p,i+1)[key]*2.05}`).join(' ');
    $('ideal').setAttribute('d',path('requested'));$('quantized').setAttribute('d',path('actual'));
    $('strengthValue').value=`A=${a}`;
    $('preview').textContent=`目标 ${s.requested.toFixed(4)}% · 量化 ${s.actual.toFixed(4)}%\n${s.ticks}/${2**bits}计数 · 名义导通时间 ${s.onUs.toFixed(4)} µs`;
    const levels=new Set(Array.from({length:200},(_,i)=>sample(p,i+1).ticks)).size;
    $('quantization').textContent=`${bits} bit，步进 ${(100/2**bits).toFixed(5)}%。A1–A200共${levels}种计数；高频下多个强度可能相同。`;
    $('dirty').textContent=!state?'未应用预览':p.hz===state.hz&&Math.abs(p.first-state.start_pct)<1e-6&&Math.abs(p.last-state.end_pct)<1e-6?'与设备一致':'编辑未应用';
  }catch(e){$('preview').textContent=e.message;$('dirty').textContent='参数无效';$('ideal').setAttribute('d','');$('quantized').setAttribute('d','');$('quantization').textContent='无效参数不会发送。';}
}
async function act(fn,restoreEditorFocus=false){
  if(busy)return;
  const epoch=++actionEpoch,focused=restoreEditorFocus?document.activeElement:null,intent=focusIntent;
  busy=true;render();
  try{await fn();}
  catch(e){if(epoch===actionEpoch){autoMessage=`操作未完成：${e.message}`;notice(e.message,true);log('ERROR',e.message);}}
  finally{if(epoch===actionEpoch){
    busy=false;render();
    if(client?.connected&&focused?.matches('input,select')&&focused.isConnected&&!focused.disabled&&
       focusIntent===intent&&document.activeElement===document.body)focused.focus({preventScroll:true});
  }}
}
function fillBridge(b){bridgeMode=b.mode??0;[b.width100_us,b.phase_start_us,b.pair_interval_ms,b.burst_coefficient].forEach((v,i)=>$(bridgeFields[i]).value=v);}
function fill(r){$('frequency').value=r.hz/1000;$('first').value=r.start_pct;$('last').value=r.end_pct;if(r.bridge)fillBridge(r.bridge);const c=r.components||components();[c.inductor_uh,c.output_cap_uf,c.input_cap_uf].forEach((v,i)=>{const id=componentFields[i];$(id).value=displayNumber(fromBase(id,v,componentUnits[id]));});const s=r.system||systemProfile();[s.battery_empty_adc,s.battery_full_adc,s.boot_timeout_s].forEach((v,i)=>$(systemFields[i]).value=v);$('batteryWarning').value=s.battery_warning_pct??15;$('batteryShutdown').value=s.battery_shutdown_pct??1;$('ledBrightness').value=s.led_brightness??s.led_brightness_pct??24;$('ledBrightnessRange').value=$('ledBrightness').value;const radio=r.radio||radioProfile();$('boardAlias').value=radio.alias;$('bleConsole').value=Number(radio.ble_console);$('txPower').value=radio.tx_power_dbm;$('pawEnabled').value=Number(r.paw?.enabled??true);}
function connectWith(kind){return act(async()=>{
  transportKind=kind;
  cancelAuto();observedIdentity=null;state=null;
  const next=new Client({timeout:kind==='BLE'?15000:3000,log,identity:r=>{if(client!==next)return;observedIdentity=r;scheduleRender();},status:r=>{if(client!==next)return;state=r;scheduleRender();},lost:e=>{if(client!==next)return;cancelAuto('连接中断，已取消待执行的自动应用。');state=null;notice(e.message,true);render();}});client=next;
  try{const r=await client.connect(kind==='BLE'?new Ble():new Usb());fill(r);autoMessage='已读取全部当前参数；修改后才会自动应用。';notice('已读取版本及全部参数；连接没有写入或恢复输出。');}
  catch(e){state=null;throw e;}
});}
$('connect').onclick=()=>connectWith('USB');
$('connectBle').onclick=()=>connectWith('BLE');
$('query').onclick=()=>{cancelAuto();act(async()=>{const r=await client.request('BOOST?');fill(r);autoMessage='已读取全部参数并覆盖编辑区；没有应用或保存。';notice(autoMessage);});};
$('stop').onclick=async()=>{
  if(!client?.connected||stopping)return;
  cancelAuto();const active=client,epoch=++actionEpoch;stopping=true;busy=true;
  autoMessage='已取消后续参数命令；等待当前命令结束后优先暂停。尚未确认输出停止。';notice(autoMessage);render();
  try{const r=await active.priorityStop();if(!r.hold)throw Error('未确认锁定');if(epoch!==actionEpoch)return;autoMessage='已确认手动暂停，后续自动应用已取消。再次修改参数或保存才恢复。';notice(autoMessage);}
  catch(e){if(epoch===actionEpoch){autoMessage=`未确认暂停：${e.message}`;notice(autoMessage,true);}}
  finally{if(epoch===actionEpoch){stopping=false;busy=false;render();}}
};
$('saveAll').onclick=event=>{if(event.detail>1)return;cancelAuto();act(async()=>{
  const r=await saveAll(client,edit(),editBridge(),editComponents(),editSystem(),editRadio(),editPaw());fill(r);
  autoMessage='全部参数已保存到设备，掉电保留。';notice('保存完成并读回核对，已允许App新波形继续输出。');
});};
$('discardChanges').onclick=()=>{
  if(!confirmAction('放弃编辑区及设备RAM中未保存的修改，恢复上次保存的开机配置？没有有效保存记录时恢复出厂值。不重启、不写入存储、不覆盖“我的默认参数”。输出会短暂停止；原来已暂停则继续暂停，否则核对后允许App新帧输出。'))return;
  act(async()=>{
    const r=await discardChanges(client);fill(r);
    autoMessage=`已放弃未保存修改，恢复${r.has_saved?'上次保存的开机配置':'出厂值（没有保存记录）'}；未重启、未写存储、默认备份保留。${r.hold?'输出保持暂停。':'已允许App后续新帧输出。'}`;notice(autoMessage);
  });
};
$('recordDefault').onclick=()=>{
  if(!confirmAction('将编辑区全部参数记录为本板的默认备份？会替换已有默认备份，不覆盖普通保存的开机配置。应用后App新帧可继续输出。'))return;
  act(async()=>{
    const r=await recordDefault(client,edit(),editBridge(),editComponents(),editSystem(),editRadio(),editPaw());fill(r);
    autoMessage='默认参数已独立备份并核对；普通开机保存记录未覆盖。';notice(autoMessage);
  });
};
$('restoreDefault').onclick=()=>{cancelAuto();act(async()=>{
  const r=await restoreDefault(client);fill(r);autoMessage='已恢复默认备份到RAM并解除暂停，App新波形可继续输出；需要作为开机配置请点“保存”。';notice(autoMessage);
});};
$('clearParameters').onclick=()=>{if(!confirmAction('清除本板调参配置和“我的默认参数”备份？此操作不可撤销，建议先导出配置。config-33及以后仅删除主调参配置和默认备份，保留IMU设置与校准；旧固件清参还会删除IMU记录。整片首刷仍会清除全部记录。保留配对记录；输出保持暂停，无线设置重新开机生效。'))return;
  act(async()=>{fill(await clearParameters(client));autoMessage='参数区已清除并读回核对，已恢复出厂参数；输出保持暂停，无线设置重启生效。';notice(autoMessage);});
};
$('restartDevice').onclick=()=>{if(!confirmAction('停止输出并重启设备？未保存的RAM修改会丢失，USB/蓝牙将断开。需要保留修改请先取消并点“保存”。'))return;
  act(async()=>{await restartDevice(client);state=null;client=null;autoMessage='设备已接受重启，请稍后重新连接；未发送任何启动输出命令。';notice(autoMessage);});
};
$('shutdownDevice').onclick=()=>{if(!confirmAction('停止输出并关机？未保存的RAM修改不会保存，蓝牙将断开。按钮被短接或外部供电时可能不会完全断电，但输出保持关闭；再次使用需重新上电。'))return;
  act(async()=>{await shutdownDevice(client);state=null;client=null;autoMessage='设备已接受关机，输出已停止。若按钮仍短接或外部供电仍在，请解除短接/断电；再次使用需重新上电。';notice(autoMessage);});
};
document.querySelectorAll('[data-boost-preset]').forEach(button=>button.onclick=()=>{
  const p=BOOST_PRESETS[button.dataset.boostPreset];
  $('frequency').value=p.hz/1000;$('first').value=p.first;$('last').value=p.last;
  componentUnits.inductor=p.unit;$('inductorUnit').value=p.unit;$('inductor').value=fromBase('inductor',p.inductor_uh,p.unit);
  componentUnits.outputCap='uF';$('outputCapUnit').value='uF';$('outputCap').value=p.output_cap_uf;
  queueApply();notice('已选择Boost和L/Cout记录；未改变H桥、App强度或波形。连接时自动应用RAM，不保存。电压为用户历史记录，不是保证输出。');
});
$('boardAlias').addEventListener('compositionstart',()=>{composing=true;cancelAuto();});
$('boardAlias').addEventListener('compositionend',()=>{composing=false;queueApply();});
$('boardAlias').addEventListener('blur',queueApply);
document.querySelectorAll('[data-bridge-preset]').forEach(button=>button.onclick=()=>{
  const p=BRIDGE_PRESETS[button.dataset.bridgePreset];
  fillBridge(p);queueApply();
});
$('disconnect').onclick=async()=>{
  cancelAuto();
  if(busy){
    ++actionEpoch;const active=client;client=null;state=null;stopping=false;busy=false;
    autoMessage='已取消后续操作并断开；已发出的命令不能撤回，未确认设备暂停，请检查App输出。';notice(autoMessage,true);render();
    await active?.close();return;
  }
  act(async()=>{
  try{const r=await client.request('BOOSTSTOP');if(!r.hold)throw Error('未确认锁定');await client.close();state=null;notice('已确认停止锁定并关闭调参连接。');}
  catch(e){await client.close();state=null;throw Error(`串口已关闭，但未确认停止：${e.message}`);}
});};
for(const id of [...fields,'strength'])$(id).addEventListener('input',preview);
for(const id of [...bridgeFields,'previewPeriod','previewLevel','detailZoom'])$(id).addEventListener('input',previewBridge);
for(const id of [...fields,...bridgeFields,...componentFields,...systemFields,...thresholdFields,...radioFields,'ledBrightness'])$(id).addEventListener('input',queueApply);
for(const id of componentFields)$(id+'Unit').addEventListener('change',()=>{
  const from=componentUnits[id],to=$(id+'Unit').value;
  if($(id).value.trim()&&Number.isFinite(Number($(id).value)))$(id).value=convertUnit(id,$(id).value,from,to);
  componentUnits[id]=to;render(); // No queueApply: same physical value, no serial command.
});
document.querySelectorAll('[data-frequency]').forEach(b=>b.onclick=()=>{$('frequency').value=b.dataset.frequency;queueApply();});
$('clear').onclick=()=>{records=[];$('log').textContent='';};
function downloadJson(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('export').onclick=()=>downloadJson(records,'boost-log.json');
$('exportConfig').onclick=()=>{
  try{
    const data=configExport({boost:edit(),bridge:editBridge(),board:editComponents(),system:editSystem(),radio:editRadio(),paw:editPaw(),units:componentUnits,identity:observedIdentity,readback:state,connected:!!client?.connected});
    downloadJson(data,`dogolab-c3-config-${data.exported_at.replace(/[:.]/g,'-')}.json`);
    notice('已导出当前编辑区配置JSON（含元件记录和版本）。导出本身不下发命令、不写NVS；之前编辑触发的自动应用仍按原计划执行。');
  }catch(e){notice(`无法导出：${e.message}`,true);}
};
window.addEventListener('beforeunload',e=>{if(client?.connected){e.preventDefault();e.returnValue='请先停止并断开串口';}});
for(const p of TX_POWERS){const o=document.createElement('option');o.value=p;o.textContent=p+' dBm';$('txPower').append(o);}
$('txPower').value='6';
sliders=mountSliders({
  onStart:()=>{cancelAuto('拖动中仅更新预览；松开后自动应用RAM，不保存。');render();},
  onEnd:queueApply,
  onCancel:()=>{cancelAuto('拖动已取消，尚未应用；再次修改参数才自动应用。');render();}
});
bindWheel($('strength'));
FAULTS.forEach((f,code)=>{const row=document.createElement('tr');for(const text of [String(code),f.name,f.detail]){const cell=document.createElement('td');cell.textContent=text;row.append(cell);}$('faultTable').append(row);});
render();
new ResizeObserver(previewBridge).observe($('overviewChart'));
