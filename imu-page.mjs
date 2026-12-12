import {Client,Usb,Ble} from './serial.mjs';
import {compatibility,RELEASE} from './model.mjs';
import {imuSetCommand,CALIBRATION_LABELS} from './imu-model.mjs';
const $=id=>document.getElementById(id);
let client=null,current=null,busy=false,timer=null,polling=false,transportKind='USB',samples=[],logs=[],epoch=0;
const fields=['imuAccelRange','imuGyroRange','imuAccelHz','imuGyroHz','imuAlpha'];
function notice(text){$('imuNotice').textContent=text;}
function clearTimer(){clearTimeout(timer);timer=null;}
function supported(){return client?.connected&&compatibility(client.last).kind==='full'&&client.last.imu_debug_supported===true;}
function render(){
 const linked=!!client?.connected,ready=supported(),active=ready&&current?.debug,cal=!!current?.calibration.active;
 $('imuUsb').disabled=$('imuBle').disabled=busy||linked;
 $('imuDisconnect').disabled=busy||!linked;
 $('imuRead').disabled=busy||!ready;$('imuOn').disabled=busy||!ready||active;
 $('imuOff').disabled=busy||!active;
 for(const id of ['imuApply','imuSave','imuLoad','imuCalibrate','imuZero','imuReset'])$(id).disabled=busy||!active||!current.ready||cal;
 $('imuCancel').disabled=busy||!active||!cal;
 for(const id of [...fields,'imuFace'])$(id).disabled=busy||cal;
 $('imuExport').disabled=!samples.length;
 $('imuVersion').textContent=client?.last?`${client.last.firmware} · ${ready?'支持板载IMU调试':'当前固件不支持，需config-26'}`:'固件版本：未连接';
 if(!current){for(const id of ['imuReady','imuNorm','imuAge','imuSaved'])$(id).textContent='未读取';$('imuNumbers').textContent='无当前采样；曲线若存在则仅为历史记录。';$('imuCalibration').textContent='未读取';$('imuBias').textContent='';$('imuProgress').value=0;return;}
 const s=current,valid=linked&&s.sample_valid&&s.ready&&s.sample_age_ms<1000;
 $('imuReady').textContent=!linked?'连接已断开，状态未知':`${s.ready?'BMI270 0x'+s.address.toString(16):'未就绪'} / ${s.debug?'调试开启':'调试关闭'} · 错误${s.error}`;
 $('imuNorm').textContent=valid?`${s.norm_g.toFixed(3)} g / ${s.paw_acceleration}`:'无新鲜数据';
 $('imuAge').textContent=`${s.sequence} / ${s.sample_age_ms} ms`;
 $('imuSaved').textContent=`${s.button?'按下':'松开'} / ${s.persistent?'已保存':s.has_saved?'RAM已修改':'尚未保存'}`;
 const fmt=v=>v.map(x=>x.toFixed(4)).join(', ');
 $('imuNumbers').textContent=valid?`原始加速度 g：${fmt(s.raw_accel_g)}\n原始角速度 °/s：${fmt(s.raw_gyro_dps)}\n校正加速度 g：${fmt(s.accel_g)}\n校正角速度 °/s：${fmt(s.gyro_dps)}\nroll / pitch / yaw °：${fmt(s.angles_deg)}`:'无新鲜采样；曲线保留历史，不代表当前状态。';
 $('imuCalibration').textContent=`${CALIBRATION_LABELS[s.calibration.status]||s.calibration.status}（${s.calibration.count}/${s.calibration.total}）`;
 $('imuProgress').value=s.calibration.count;
 $('imuBias').textContent=`加速度零偏 g：${fmt(s.settings.accel_bias_g)}\n陀螺零偏 °/s：${fmt(s.settings.gyro_bias_dps)}`;
}
function fill(s){const p=s.settings;[p.accel_range_g,p.gyro_range_dps,p.accel_hz,p.gyro_hz,p.alpha].forEach((v,i)=>$(fields[i]).value=v);}
function chart(id,key){
 const svg=$(id),ns='http://www.w3.org/2000/svg';svg.replaceChildren();
 const add=(tag,a,text)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(a))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;svg.append(e);};
 if(!samples.length){add('text',{x:20,y:90,fill:'#a7b8c9'},'等待采样');return;}
 const low=Math.min(0,...samples.flatMap(s=>s[key])),high=Math.max(0,...samples.flatMap(s=>s[key])),span=Math.max(high-low,key==='angles_deg'?2:0.1),min=low-span*0.1,max=high+span*0.1;
 const first=samples[0].t,last=samples.at(-1).t,dt=Math.max(1,last-first),x=t=>65+620*(t-first)/dt,y=v=>145-125*(v-min)/(max-min);
 for(let i=0;i<3;i++){const v=min+(max-min)*i/2;add('path',{d:`M65 ${y(v)} H685`,stroke:'#293a4d'});add('text',{x:2,y:y(v)+4,fill:'#a7b8c9','font-size':12},v.toFixed(2));}
 ['#ff9aa8','#70e3b4','#81b9ff'].forEach((color,i)=>add('path',{d:samples.map((s,n)=>`${n?'L':'M'}${x(s.t)},${y(s[key][i])}`).join(' '),stroke:color,fill:'none','stroke-width':2}));
 add('text',{x:65,y:172,fill:'#a7b8c9','font-size':12},first.toFixed(1)+'s');add('text',{x:685,y:172,fill:'#a7b8c9','font-size':12,'text-anchor':'end'},last.toFixed(1)+'s');
}
let start=performance.now();
function received(r){current=r;if(r.ok&&r.sample_valid&&r.ready&&r.sample_age_ms<1000&&samples.at(-1)?.sequence!==r.sequence){samples.push({t:(performance.now()-start)/1000,sequence:r.sequence,accel_g:r.accel_g,gyro_dps:r.gyro_dps,angles_deg:r.angles_deg,raw_accel_g:r.raw_accel_g,raw_gyro_dps:r.raw_gyro_dps});if(samples.length>150)samples.shift();for(const [id,key] of [['imuAccelChart','accel_g'],['imuGyroChart','gyro_dps'],['imuAngleChart','angles_deg']])chart(id,key);}render();}
function schedule(){clearTimer();if(client?.connected&&current?.debug&&!document.hidden)timer=setTimeout(poll,transportKind==='BLE'?700:250);}
async function poll(){if(busy||polling)return;polling=true;try{await client.request('IMU?');}catch(e){notice(e.message);}finally{polling=false;render();if(!busy)schedule();}}
async function act(fn){if(busy)return;busy=true;clearTimer();const token=++epoch;render();try{await client?.pendingDone;await fn();}catch(e){notice(e.message);}finally{if(token===epoch){busy=false;render();schedule();}}}
async function command(text){if(!supported())throw Error('需要config-26及IMU调试能力');const stop=await client.request('BOOSTSTOP');if(!stop.hold)throw Error('设备未确认暂停，未执行IMU操作');return client.request(text);}
function connect(kind){return act(async()=>{transportKind=kind;current=null;samples=[];start=performance.now();
 const next=new Client({timeout:kind==='BLE'?15000:5000,imu:received,status:render,lost:e=>{clearTimer();notice('连接中断：'+e.message+'。设备调试会话最多15秒后关闭，输出不自动恢复。');render();},log:(d,v)=>{logs.push(`${new Date().toLocaleTimeString()} ${d} ${v}`);if(logs.length>200)logs.shift();$('imuLog').textContent=logs.join('\n');}});client=next;
 await client.connect(kind==='BLE'?new Ble():new Usb());if(!supported()){notice('设备不支持IMU调试，需升级config-26。连接未修改设备。');return;}
 fill(await client.request('IMU?'));notice('已连接并读取；点击启用调试后开始自动刷新，输出将保持暂停。');
});}
$('imuUsb').onclick=()=>connect('USB');$('imuBle').onclick=()=>connect('BLE');
$('imuOn').onclick=()=>act(async()=>{fill(await command('IMUON'));notice('IMU调试已开启，刺激输出保持暂停。');});
$('imuOff').onclick=()=>act(async()=>{await command('IMUOFF');notice('调试已关闭；正常爪印功能不受此开关影响。输出仍暂停。');});
$('imuRead').onclick=()=>act(async()=>{fill(await client.request('IMU?'));notice('已读取设备IMU参数并更新编辑区。');});
$('imuApply').onclick=()=>act(async()=>{const values=fields.map(id=>{if(!$(id).value.trim())throw Error('请填写完整IMU参数');return Number($(id).value);});const [accel_range_g,gyro_range_dps,accel_hz,gyro_hz,alpha]=values;fill(await command(imuSetCommand({accel_range_g,gyro_range_dps,accel_hz,gyro_hz,alpha})));notice('IMU参数已应用并核对，尚未保存。');});
$('imuSave').onclick=()=>act(async()=>{const r=await command('IMUSAVE');if(!r.persistent)throw Error('未确认保存成功');fill(r);notice('设备当前IMU设置与零偏已单独保存；未应用的编辑框内容不会被保存。');});
$('imuLoad').onclick=()=>{if(!confirm('放弃IMU的RAM修改，恢复已保存IMU设置；无保存记录时恢复IMU默认值？不重启、不改主调参配置。'))return;act(async()=>{fill(await command('IMULOAD'));notice('已恢复IMU设置，输出保持暂停。');});};
$('imuCalibrate').onclick=()=>act(async()=>{await command('IMUCAL '+$('imuFace').value);notice('正在采样，请保持板子静止；完成后核对零偏并保存。');});
$('imuCancel').onclick=()=>act(async()=>{await command('IMUCANCEL');notice('校准已取消，原零偏保留。');});
$('imuZero').onclick=()=>act(async()=>{await command('IMUZERO');notice('姿态积分已重置；这不是绝对航向校准。');});
$('imuReset').onclick=()=>{if(!confirm('清零当前RAM中的加速度及陀螺零偏？不自动覆盖已保存IMU记录。'))return;act(async()=>{await command('IMURESET');notice('RAM零偏已清零，未保存。');});};
$('imuDisconnect').onclick=()=>act(async()=>{try{if(current?.debug)await command('IMUOFF');}finally{await client.close();current=null;}notice('已断开；没有发送恢复刺激输出命令。');});
$('imuExport').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({firmware:client?.last?.firmware,transport:transportKind,settings:current?.settings,samples},null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='dogolab-imu-samples.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimer();notice('页面转入后台，已停止自动查询；设备15秒后自动关闭调试，不恢复输出。');}else if(supported()&&!busy&&!polling)poll();});
addEventListener('beforeunload',e=>{if(client?.connected){e.preventDefault();e.returnValue='';}});
$('imuFooter').textContent=`Web ${RELEASE.webVersion} · 数据与导出文件仅在本机处理`;
for(const id of ['imuAccelChart','imuGyroChart','imuAngleChart'])chart(id,'accel_g');render();
