import test from 'node:test';
import {RELEASE,CONFIG_CURRENT_FIRMWARE,CONFIG_CURRENT_BENCH_FIRMWARE} from '../model.mjs';
import {CONFIG_MAINTENANCE_FIRMWARE,CONFIG_MAINTENANCE_BENCH_FIRMWARE} from '../model.mjs';
import {CONFIG_OTA2_FIRMWARE,CONFIG_OTA2_BENCH_FIRMWARE} from '../model.mjs';
import {CONFIG_BENCH_FIRMWARE,CONFIG_V9_FIRMWARE,CONFIG_OTA_FIRMWARE,CONFIG_OTA_BENCH_FIRMWARE,CONFIG_LED_FIRMWARE,CONFIG_LED_BENCH_FIRMWARE} from '../model.mjs';
import assert from 'node:assert/strict';
import {profile,sample,resolution,readReply,FIRMWARE,LEGACY_FIRMWARE,BRIDGE_V2_FIRMWARE,BRIDGE_V3_FIRMWARE,bridgeProfile,bridgeCommand,bridgePreview,BRIDGE_PRESETS} from '../model.mjs';
import {Client,Ble,BLE_UUIDS} from '../serial.mjs';
import {CONFIG_FIRMWARE,CONFIG_V5_FIRMWARE,CONFIG_V6_FIRMWARE,CONFIG_V7_FIRMWARE,radioProfile,radioCommand,TX_POWERS,systemProfile,components,bridgeTimeline,compatibility} from '../model.mjs';
import {saveAll,applyAll,recordDefault,restoreDefault,clearParameters} from '../save.mjs';
import {FAULTS,faultInfo,CONFIG_V8_FIRMWARE} from '../model.mjs';
import {sliderBounds,SLIDER_FIELDS,wheelValue} from '../sliders.mjs';
import {MAX_DUTY_PERCENT,frequencyHz} from '../model.mjs';
import {toBase,fromBase,convertUnit,configExport} from '../config-file.mjs';
import {CONFIG_V8_BROKEN_FIRMWARE} from '../model.mjs';

test('config22 remains writable after indicator gate fix',()=>{
  for(const mode of ['full','bench']){
    const r=fullReply('status',{protocol:13,firmware:`2026-12-11-${mode}-config-22-ble5-dglab3`,build_mode:mode==='full'?'production':'held_key_bench',system:systemProfile(2290,2880,300,undefined,24,15,1)});
    assert.equal(compatibility(readReply('BOOST '+JSON.stringify(r))).kind,'full');
  }
});

test('config16 remains writable after OTA indicator firmware release',()=>{
  for(const mode of ['full','bench']){
    const r=fullReply('status',{protocol:12,firmware:`2026-12-09-${mode}-config-16-ble5-dglab3`});
    assert.equal(compatibility(r).kind,'full');
    assert.match(compatibility(r).text,/升级config-18/);
  }
});

test('config14 remains writable and config15 optional scheduler diagnostics survive parsing',()=>{
  for(const firmware of [CONFIG_MAINTENANCE_FIRMWARE,CONFIG_MAINTENANCE_BENCH_FIRMWARE,'2026-12-09-full-config-15-ble5-dglab3','2026-12-09-bench-config-15-ble5-dglab3']){
    const r=fullReply('status',{protocol:11,firmware,build_mode:firmware.includes('-full-')?'production':'held_key_bench',system:systemProfile(2290,2880,300,50)});
    assert.equal(compatibility(readReply('BOOST '+JSON.stringify(r))).kind,'full');
    r.scheduler={event_idle:true,iterations:123,waits:4};
    assert.deepEqual(readReply('BOOST '+JSON.stringify(r)).scheduler,r.scheduler);
  }
});

test('known broken v8 remains readable but never writable',()=>{
  const broken=fullReply('status',{protocol:8,firmware:CONFIG_V8_BROKEN_FIRMWARE,fault:2,timer_hz:0,pwm_output:{register_ticks:-1,register_pct:-1,effective_strength:0,active:false}});
  assert.equal(compatibility(broken).kind,'readonly');
  assert.equal(readReply('BOOST '+JSON.stringify(broken)).fault,2);
});

test('OTA2 identities retain brightness protocol11 and mode checking',()=>{
 for(const firmware of [CONFIG_OTA2_FIRMWARE,CONFIG_OTA2_BENCH_FIRMWARE]){
  const r=fullReply('status',{protocol:11,firmware,build_mode:firmware===CONFIG_OTA2_FIRMWARE?'production':'held_key_bench',system:systemProfile(2290,2880,300,50)});
  assert.equal(compatibility(readReply('BOOST '+JSON.stringify(r))).kind,'full');
  assert.equal(r.system.led_brightness_pct,50);
  assert.throws(()=>readReply('BOOST '+JSON.stringify({...r,build_mode:r.build_mode==='production'?'held_key_bench':'production'})));
 }
});

test('v9 requires baseline and Paw state, v8.1 remains readable only',()=>{
  const old=fullReply('status',{protocol:8,firmware:CONFIG_V8_FIRMWARE});delete old.paw;delete old.defaults;
  assert.equal(compatibility(readReply('BOOST '+JSON.stringify(old))).kind,'readonly');
  for(const patch of [{paw:null},{paw:{enabled:1,active:true}},{defaults:null},{defaults:{available:false,matches:true}}])assert.throws(()=>readReply('BOOST '+JSON.stringify(fullReply('status',patch))));
});
test('default snapshot is separate from normal save, verified before resume',async()=>{
  const sent=[];let hold=true,baseline=false;
  const client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);if(cmd==='DEFAULTSAVE')baseline=true;if(cmd==='BOOSTRUN')hold=false;return fullReply('status',{hold,paw:{enabled:false,active:true},defaults:{available:baseline,matches:baseline}});}};
  await recordDefault(client,profile(25000,.45,90),bridgeProfile(150,500,1,7.5),components(),systemProfile(),radioProfile(),false);
  assert.ok(sent.includes('PAWSET 0'));assert.ok(sent.indexOf('DEFAULTSAVE')<sent.indexOf('BOOSTRUN'));assert.ok(!sent.includes('CONFIGSAVE'));assert.equal(sent.at(-1),'BOOST?');
});
test('default save mismatch stays held, never resumes or overwrites normal boot config',async()=>{
  const sent=[],client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);return fullReply();}};
  await assert.rejects(recordDefault(client,profile(25000,.45,90),bridgeProfile(150,500,1,7.5),components(),systemProfile(),radioProfile(),true),/备份/);
  assert.equal(sent.at(-1),'BOOSTSTOP');assert.ok(!sent.includes('CONFIGSAVE')&&!sent.includes('BOOSTRUN'));
});
test('restore baseline verifies then releases for fresh App frames without saving',async()=>{
  const sent=[],r=fullReply('status',{defaults:{available:true,matches:true},paw:{enabled:false,active:true}});
  const client={last:r,connected:true,async request(cmd){sent.push(cmd);if(cmd==='BOOSTRUN')r.hold=false;return r;}};
  const result=await restoreDefault(client);assert.equal(result.paw.enabled,false);assert.equal(result.hold,false);
  assert.deepEqual(sent,['BOOSTSTOP','DEFAULTLOAD','BOOSTRUN','BOOST?']);
  sent.length=0;client.last=fullReply();await assert.rejects(restoreDefault(client));assert.deepEqual(sent,[]);
});
test('failed restore reasserts stop and never saves or resumes',async()=>{
  const sent=[],client={last:fullReply('status',{defaults:{available:true,matches:false}}),connected:true,async request(cmd){sent.push(cmd);return fullReply();}};
  await assert.rejects(restoreDefault(client));assert.deepEqual(sent,['BOOSTSTOP','DEFAULTLOAD','BOOSTSTOP']);
});
test('fault explanations cover firmware enum and preserve unknown codes',()=>{
  assert.equal(FAULTS.length,9);assert.match(faultInfo(2).name,/PWM/);assert.match(faultInfo(6).detail,/500 ms/);
  assert.match(faultInfo(99).name,/未知/);assert.ok(FAULTS.every(f=>f.name&&f.detail));
});
test('export includes Paw flag and detects Paw-only draft changes',()=>{
  const r=fullReply('status',{components:components(330,4.7,100),persistent:true});
  const data=configExport({...exportArgs(),paw:false,readback:r});
  assert.equal(data.config.paw.enabled,false);assert.equal(data.verification.editor_saved_at_last_readback,false);
});

test('component units convert without changing protocol quantities',()=>{
  assert.equal(convertUnit('inductor',330,'uH','mH'),.33);
  assert.equal(toBase('inductor',.33,'mH'),330);
  assert.equal(convertUnit('outputCap',4.7,'uF','nF'),4700);
  assert.equal(toBase('inputCap',4700,'nF'),4.7);
  let v=4.7;for(let i=0;i<100;i++)v=convertUnit('outputCap',convertUnit('outputCap',v,'uF','nF'),'nF','uF');
  assert.equal(v,4.7);
  assert.equal(fromBase('inputCap',1e6,'nF'),1e9);
});
test('component units validate base ranges, blanks, zero and incompatible units',()=>{
  assert.equal(toBase('inductor',1000,'mH'),1e6);
  assert.equal(toBase('inputCap',1e9,'nF'),1e6);
  assert.equal(toBase('outputCap',0,'nF'),0);
  for(const value of ['',NaN,Infinity,-1])assert.throws(()=>toBase('inductor',value,'mH'));
  assert.throws(()=>toBase('inductor',1001,'mH'));
  assert.throws(()=>toBase('inductor',1,'nF'));
});
const exportArgs=()=>({boost:profile(25000,.45,90),bridge:bridgeProfile(150,500,1,7.5),board:components(330,4.7,100)});
test('configuration export has canonical units, schema and no playback commands',()=>{
  const data=configExport({...exportArgs(),units:{inductor:'mH',outputCap:'nF',inputCap:'uF'},now:new Date('2026-12-08T00:00:00Z')});
  assert.equal(data.schema_version,4);assert.equal(data.source,'editor');
  assert.deepEqual(data.config.components,components(330,4.7,100));
  assert.deepEqual(data.config.boost,{hz:25000,start_pct:.45,end_pct:90});
  assert.equal(data.device_identity,null);assert.equal(data.verification.matches_last_readback,null);
  assert.equal(data.verification.editor_saved_at_last_readback,null);
  assert.equal(data.config.strength,undefined);assert.equal(data.config.playing,undefined);
  assert.equal(data.exported_at,'2026-12-08T00:00:00.000Z');
});
test('export separates saved device snapshot from an unapplied editor draft',()=>{
  const readback=fullReply('status',{components:components(330,4.7,100),persistent:true});
  const data=configExport({...exportArgs(),readback,connected:true,identity:readback});
  assert.equal(data.verification.editor_saved_at_last_readback,true);
  const draft=configExport({...exportArgs(),boost:profile(30000,1,50),readback});
  assert.equal(draft.verification.saved_at_last_readback,true);
  assert.equal(draft.verification.editor_saved_at_last_readback,false);
  assert.equal(draft.verification.matches_last_readback,false);
});
test('invalid configuration export never silently substitutes defaults',()=>{
  assert.throws(()=>configExport({...exportArgs(),board:components(-1)}));
  assert.throws(()=>configExport({...exportArgs(),bridge:{...bridgeProfile(150,500,1,7.5),width100_us:0}}));
  assert.throws(()=>configExport({...exportArgs(),units:{inductor:'nF'}}));
});

test('wheel increments, precision, limits and invalid drafts',()=>{
  assert.equal(wheelValue(25,SLIDER_FIELDS.frequency,-100),26);
  assert.equal(wheelValue(25,SLIDER_FIELDS.frequency,100,true),24.9);
  assert.equal(wheelValue(.45,SLIDER_FIELDS.first,-1),.55);
  assert.equal(wheelValue(.45,SLIDER_FIELDS.first,1,true),.44);
  assert.equal(wheelValue(150,SLIDER_FIELDS.width100,-1,true),151);
  assert.equal(wheelValue(1,SLIDER_FIELDS.frequency,100),1);
  assert.equal(wheelValue(MAX_DUTY_PERCENT,SLIDER_FIELDS.last,-100),MAX_DUTY_PERCENT);
  assert.equal(wheelValue(1,{min:1,max:1,step:1},-100),1);
  assert.equal(wheelValue(25,null,-100),null);
  for(const value of [NaN,Infinity,0.9,1001])assert.equal(wheelValue(value,SLIDER_FIELDS.frequency,-100),null);
  assert.equal(wheelValue(25,SLIDER_FIELDS.frequency,0),null);
  assert.equal(wheelValue(25,SLIDER_FIELDS.frequency,NaN),null);
  assert.equal(wheelValue(25.0005,SLIDER_FIELDS.frequency,-100),null);
  assert.equal(wheelValue(150.5,SLIDER_FIELDS.width100,-100),null);
  const v={frequency:25,first:.45,last:50,width100:150,phaseStart:151,pairInterval:1,burstCoefficient:7.5};
  assert.equal(wheelValue(50,sliderBounds('first',v),-100),50);
  assert.equal(wheelValue(151,sliderBounds('phaseStart',v),100),151);
});
test('slider ranges cover firmware bounds and preserve coupled validity',()=>{
  const v={frequency:25,first:.45,last:90,width100:150,phaseStart:500,pairInterval:1,burstCoefficient:7.5};
  assert.equal(Object.keys(SLIDER_FIELDS).length,8);
  assert.deepEqual([sliderBounds('ledBrightness',v).min,sliderBounds('ledBrightness',v).max],[0,255]);
  assert.equal(sliderBounds('frequency',v).max,1000);
  assert.equal(sliderBounds('first',v).max,90);
  assert.equal(sliderBounds('last',v).min,.45);
  assert.equal(sliderBounds('phaseStart',v).max,848);
  assert.equal(sliderBounds('width100',{...v,phaseStart:9997,pairInterval:10}).max,1);
  assert.equal(sliderBounds('phaseStart',{...v,width100:1,pairInterval:10}).max,9997);
  assert.equal(sliderBounds('pairInterval',{...v,width100:1,phaseStart:9997,pairInterval:10}).min,10);
  assert.equal(sliderBounds('first',{...v,last:NaN}),null);
  assert.equal(sliderBounds('phaseStart',{...v,width100:1.5}),null);
  for(const width of [1,100,200])for(const interval of [1,5,10]){
    const bounds=sliderBounds('phaseStart',{...v,width100:width,pairInterval:interval});
    for(const phase of [bounds.min,bounds.max])assert.doesNotThrow(()=>bridgeProfile(width,phase,interval,31));
  }
});
test('duty upper endpoint must remain below 100 after firmware float32 conversion',()=>{
  assert.doesNotThrow(()=>profile(1000000,0,MAX_DUTY_PERCENT));
  assert.throws(()=>profile(25000,0,99.999999));
});
test('kHz conversion removes floating point noise but rejects sub-Hz steps',()=>{
  assert.equal(frequencyHz('16.001'),16001);
  assert.equal(frequencyHz('1000'),1000000);
  assert.throws(()=>frequencyHz('25.0001'));
  assert.throws(()=>frequencyHz('bad'));
});
function reply(message='status',extra={}){
  const p=profile(25000,.45,90),a=sample(p,1),b=sample(p,200);
  return {protocol:4,firmware:FIRMWARE,wait_fresh_frame:false,bridge:bridgeProfile(150,500,1,7.5),ok:true,message,hz:p.hz,timer_hz:p.hz,bits:resolution(p.hz),start_pct:p.first,end_pct:p.last,a1_ticks:a.ticks,a200_ticks:b.ticks,a1_actual_pct:a.actual,a200_actual_pct:b.actual,hold:true,fault:0,...extra};
}
function fullReply(message='status',extra={}){
  return reply(message,{protocol:10,firmware:CONFIG_FIRMWARE,build_mode:'production',debug_ble:{ready:true,advertising:true,connected:false,address:'AA:BB:CC:DD:EE:FF'},paw:{enabled:true,active:true},defaults:{available:false,matches:false},pwm_output:{register_ticks:0,register_pct:0,effective_strength:0,active:false},radio:radioProfile(),radio_active:radioProfile(),tx_power_readback_dbm:6,usb_name_configurable:false,storage_supported:true,persistent:false,has_saved:false,boot_source:'defaults',components:components(),system:systemProfile(),versions:{ble_config:'5.0',ble_stack:'NimBLE-Arduino 2.5.1',dglab_protocol:'3.0',paw_protocol:'1.1'},battery:{adc_raw:2585,adc_pin_mv:1000,percent:50,sample_age_ms:100},...extra});
}
test('config12 requires numeric brightness and preserves production/bench identity',()=>{
  for(const [firmware,build_mode] of [[CONFIG_LED_FIRMWARE,'production'],[CONFIG_LED_BENCH_FIRMWARE,'held_key_bench']]){
    const r=fullReply('status',{protocol:11,firmware,build_mode,system:systemProfile(2290,2880,300,40)});
    assert.equal(compatibility(r).kind,'full');assert.equal(readReply('BOOST '+JSON.stringify(r)).system.led_brightness_pct,40);
    for(const x of [undefined,-1,101,1.5,'40',null])assert.throws(()=>readReply('BOOST '+JSON.stringify({...r,system:{...r.system,led_brightness_pct:x}})));
  }
});
test('brightness validates before sending and extends SYSTEMSET only on protocol11',async()=>{
  for(const x of [-1,101,1.5,'',null,true,NaN])assert.throws(()=>systemProfile(2290,2880,300,x));
  let s=systemProfile(2290,2880,300,100),hold=true,persistent=false;const writes=[];
  const state=()=>fullReply('status',{protocol:11,firmware:CONFIG_LED_FIRMWARE,system:s,hold,persistent});
  const client={last:state(),connected:true,async request(cmd){writes.push(cmd);if(cmd.startsWith('SYSTEMSET '))s=systemProfile(...cmd.split(' ').slice(1));if(cmd==='BOOSTSTOP')hold=true;if(cmd==='BOOSTRUN'||cmd==='CONFIGSAVE')hold=false;if(cmd==='CONFIGSAVE')persistent=true;return state();}};
  const p=profile(25000,.45,90),b=bridgeProfile(150,500,1,7.5),c=components();
  const r=await saveAll(client,p,b,c,systemProfile(2290,2880,300,40),radioProfile(),true);
  assert.equal(r.system.led_brightness_pct,40);assert.ok(writes.includes('SYSTEMSET 2290 2880 300 40'));
  assert.equal(writes.filter(x=>x==='CONFIGSAVE').length,1);
  writes.length=0;client.last=fullReply();
  await assert.rejects(applyAll(client,p,b,c,s,radioProfile(),true),/不支持亮度/);assert.equal(writes.length,0);
});
test('brightness export identifies new target and detects unsaved brightness',()=>{
  const r=fullReply('status',{protocol:11,firmware:CONFIG_LED_FIRMWARE,system:systemProfile(2290,2880,300,100),persistent:true});
  const out=configExport({boost:profile(r.hz,r.start_pct,r.end_pct),bridge:r.bridge,board:r.components,system:systemProfile(2290,2880,300,40),readback:r});
  assert.equal(out.config.system.led_brightness_pct,40);assert.equal(out.target.firmware,CONFIG_LED_FIRMWARE);assert.equal(out.target.protocol,11);assert.equal(out.verification.matches_last_readback,false);
});
test('protocol10 distinguishes held-key bench from production and requires debug identity state',()=>{
  const bench=fullReply('status',{firmware:CONFIG_BENCH_FIRMWARE,build_mode:'held_key_bench'});
  assert.equal(compatibility(bench).kind,'full');assert.ok(readReply('BOOST '+JSON.stringify(bench)));
  for(const patch of [{build_mode:'production'},{debug_ble:null},{debug_ble:{...bench.debug_ble,address:'bad'}}])assert.throws(()=>readReply('BOOST '+JSON.stringify({...bench,...patch})));
  const old=fullReply('status',{protocol:9,firmware:CONFIG_V9_FIRMWARE});delete old.build_mode;delete old.debug_ble;
  assert.ok(readReply('BOOST '+JSON.stringify(old)));assert.equal(compatibility(old).kind,'readonly');
});
test('config11 OTA firmware retains protocol10 configuration compatibility',()=>{
  for(const [firmware,build_mode] of [[CONFIG_OTA_FIRMWARE,'production'],[CONFIG_OTA_BENCH_FIRMWARE,'held_key_bench']]){
    const r=fullReply('status',{firmware,build_mode});
    assert.equal(compatibility(r).kind,'full');
    assert.ok(readReply('BOOST '+JSON.stringify(r)));
    assert.throws(()=>readReply('BOOST '+JSON.stringify({...r,build_mode:build_mode==='production'?'held_key_bench':'production'})));
  }
});
test('version compatibility does not accept an arbitrary protocol8 firmware',()=>{
  assert.equal(compatibility(fullReply()).kind,'full');
  assert.equal(compatibility(reply()).kind,'readonly');
  assert.equal(compatibility({...fullReply(),firmware:'future'}).kind,'mismatch');
  assert.equal(compatibility(null).kind,'unknown');
});

test('system settings validate ADC order, full 12-bit range and timeout disable',()=>{
  assert.deepEqual(systemProfile(),{battery_empty_adc:2290,battery_full_adc:2880,boot_timeout_s:300});
  assert.equal(systemProfile(0,4095,0).boot_timeout_s,0);
  assert.equal(systemProfile(1,2,86400).boot_timeout_s,86400);
  for(const args of [[2,2,300],[3000,2000,300],[-1,2880,300],[0,4096,300],[0,1,86401],[0,1,1.5],[0,NaN,0]])assert.throws(()=>systemProfile(...args));
});
test('v6 requires system telemetry and version fields while v5 stays read only',()=>{
  for(const patch of [{system:null},{system:{battery_empty_adc:3000,battery_full_adc:2000,boot_timeout_s:300}},{versions:null},{battery:{adc_raw:5000,adc_pin_mv:1000,percent:50,sample_age_ms:0}},{battery:null}])assert.throws(()=>readReply('BOOST '+JSON.stringify(fullReply('status',patch))));
  const old=fullReply('status',{protocol:5,firmware:CONFIG_V5_FIRMWARE});delete old.system;delete old.versions;delete old.battery;
  assert.ok(readReply('BOOST '+JSON.stringify(old)));assert.equal(compatibility(old).kind,'readonly');
});
test('system transaction verifies settings and holds on mismatch or invalid input',async()=>{
  const s=systemProfile(2000,3100,600),p=profile(25000,.45,90),b=bridgeProfile(150,500,1,7.5),c=components(),sent=[];
  const client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);return fullReply('status',{hold:cmd!=='BOOSTRUN',system:systemProfile()});}};
  await assert.rejects(applyAll(client,p,b,c,s),/不一致/);
  assert.ok(sent.includes('SYSTEMSET 2000 3100 600'));assert.equal(sent.at(-1),'BOOSTSTOP');assert.equal(sent.includes('BOOSTRUN'),false);
  sent.length=0;await assert.rejects(applyAll(client,p,b,c,{...s,boot_timeout_s:-1}));assert.deepEqual(sent,[]);
});
test('export includes calibration timeout and version metadata, detects system-only edits',()=>{
  const readback=fullReply('status',{components:components(330,4.7,100),persistent:true});
  const system=systemProfile(2000,3100,0),data=configExport({...exportArgs(),system,readback});
  assert.deepEqual(data.config.system,system);assert.equal(data.versions.dglab_protocol,'3.0');
  assert.equal(data.verification.matches_last_readback,false);assert.equal(data.target.protocol,10);
});
test('automatic apply resumes RAM settings without saving NVS',async()=>{
  const p=profile(25000,.45,90),b=bridgeProfile(150,500,1,7.5),c=components(),sent=[];
  let hold=true;
  const client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);if(cmd==='BOOSTRUN')hold=false;return fullReply('status',{hold});}};
  const r=await applyAll(client,p,b,c);
  assert.equal(r.persistent,false);
  assert.deepEqual(sent,['BOOSTSTOP','BOOSTSET 25000 0.45 90','BRIDGESET 150 500 1 7.5','BOARDSET 0 0 0','SYSTEMSET 2290 2880 300','RADIOSET 0 6 444f474f4c4142','PAWSET 1','BOOST?','BOOSTRUN','BOOST?']);
});
test('automatic apply failure never saves, stays held and is not retried',async()=>{
  const sent=[],client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);if(cmd==='BOOSTRUN')throw Error('cannot arm');return fullReply();}};
  await assert.rejects(applyAll(client,profile(25000,.45,90),bridgeProfile(150,500,1,7.5),components()));
  assert.equal(sent.at(-1),'BOOSTSTOP');assert.equal(sent.includes('CONFIGSAVE'),false);
});
test('formal persistence fields and metadata are required and validated',()=>{
  assert.ok(readReply('BOOST '+JSON.stringify(fullReply())));
  for(const patch of [{components:null},{storage_supported:false},{persistent:'yes'},{has_saved:null},{components:{inductor_uh:NaN,output_cap_uf:0,input_cap_uf:0}}])assert.throws(()=>readReply('BOOST '+JSON.stringify(fullReply('status',patch))));
  assert.throws(()=>components(-1,0,0));assert.throws(()=>components(1,Infinity,0));
});
test('timeline reflects all four fields, levels, cycles and alternating mode',()=>{
  const p=bridgeProfile(150,500,1,7.5),s=bridgeTimeline(p,100,100);
  assert.equal(s.events.length,8);assert.equal(s.events[1].start,500);
  assert.equal(s.events[2].start,1000);assert.equal(s.events[0].width,150);
  assert.equal(bridgeTimeline({...p,burst_coefficient:15},100,100).events.length,16);
  assert.equal(bridgeTimeline({...p,pair_interval_ms:3},100,100).events[2].start,3000);
  assert.equal(bridgeTimeline({...p,phase_start_us:700},100,100).events[1].start,700);
  assert.equal(bridgeTimeline({...p,width100_us:200},100,100).events[0].width,200);
  assert.equal(bridgeTimeline(p,50,10).events[0].width,75);
  assert.deepEqual(bridgeTimeline(p,0,10).events,[]);
  const alt=bridgeTimeline(BRIDGE_PRESETS.legacy020,100,10);
  assert.deepEqual(alt.events,[{start:0,width:100,polarity:-1},{start:10000,width:100,polarity:1}]);
  assert.equal(alt.durationUs,20000);assert.throws(()=>bridgeTimeline(p,NaN,10));
});
test('save transaction validates, stages, verifies, saves and resumes without BOOSTRUN',async()=>{
  const p=profile(50000,.7,50),b=bridgeProfile(120,800,3,15),c=components(330,4.7,100),sent=[];
  let persisted=false;
  const client={last:fullReply(),connected:true,async request(cmd){
    sent.push(cmd);if(cmd==='CONFIGSAVE')persisted=true;
    return {hz:p.hz,start_pct:p.first,end_pct:p.last,bridge:b,components:c,system:systemProfile(),radio:radioProfile(),paw:{enabled:true,active:true},hold:!persisted,persistent:persisted};
  }};
  await saveAll(client,p,b,c);
  assert.deepEqual(sent,['BOOSTSTOP','BOOSTSET 50000 0.7 50','BRIDGESET 120 800 3 15','BOARDSET 330 4.7 100','SYSTEMSET 2290 2880 300','RADIOSET 0 6 444f474f4c4142','PAWSET 1','BOOST?','CONFIGSAVE','BOOST?']);
  sent.length=0;await assert.rejects(saveAll(client,{...p,last:100},b,c));assert.deepEqual(sent,[]);
  client.last=reply();await assert.rejects(saveAll(client,p,b,c));assert.deepEqual(sent,[]);
});
test('failure or mismatched stage must never save/resume; save errors reassert STOP',async()=>{
  const p=profile(25000,.45,90),b=bridgeProfile(150,500,1,7.5),c=components();
  for(const failure of ['BOOSTSET','BOOST?','CONFIGSAVE','post-save']){
    const sent=[];let saved=false;
    const client={last:fullReply(),connected:true,async request(cmd){
      sent.push(cmd);
      if(cmd.startsWith(failure)|| (failure==='post-save'&&saved&&cmd==='BOOST?'))throw Error('injected failure');
      if(cmd==='CONFIGSAVE')saved=true;
      return fullReply('status',{hold:!saved,persistent:saved});
    }};
    await assert.rejects(saveAll(client,p,b,c));
    assert.equal(sent.at(-1),'BOOSTSTOP');assert.equal(sent.includes('BOOSTRUN'),false);
    if(['BOOSTSET','BOOST?'].includes(failure))assert.equal(sent.includes('CONFIGSAVE'),false);
  }
  const sent=[],client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);return fullReply('status',{end_pct:89});}};
  await assert.rejects(saveAll(client,p,b,c),/不一致/);assert.equal(sent.includes('CONFIGSAVE'),false);
});
test('resume waiting state and protocol3 backwards compatibility',()=>{
  const v4=reply('status',{wait_fresh_frame:true});assert.equal(readReply('BOOST '+JSON.stringify(v4)).wait_fresh_frame,true);
  delete v4.wait_fresh_frame;assert.throws(()=>readReply('BOOST '+JSON.stringify(v4)));
  v4.protocol=3;v4.firmware=BRIDGE_V3_FIRMWARE;assert.ok(readReply('BOOST '+JSON.stringify(v4)));
});
test('versioned RMT presets match historical parameter sets',()=>{
  assert.equal(bridgeCommand(BRIDGE_PRESETS.rmt040),'BRIDGESET 100 500 1 15');
  assert.equal(bridgeCommand(BRIDGE_PRESETS.rmt041),'BRIDGESET 150 500 1 7.5');
  assert.equal(bridgeCommand(BRIDGE_PRESETS.legacy020),'BRIDGESET 100 500 1 15 1');
  assert.deepEqual([10,50,100].map(ms=>bridgePreview(BRIDGE_PRESETS.rmt040,100,ms).pairs),[1,3,4]);
  assert.deepEqual([10,50,100].map(ms=>bridgePreview(BRIDGE_PRESETS.rmt041,100,ms).pairs),[1,1,2]);
});
test('alternating mode requires exact preset and explicit mode readback',()=>{
  assert.throws(()=>bridgeProfile(150,500,1,15,1));
  assert.throws(()=>bridgeProfile(100,500,1,15,2));
  const old=reply('status',{protocol:2,firmware:BRIDGE_V2_FIRMWARE});delete old.bridge.mode;
  assert.equal(readReply('BOOST '+JSON.stringify(old)).bridge.mode,0);
  const bad=reply();delete bad.bridge.mode;
  assert.throws(()=>readReply('BOOST '+JSON.stringify(bad)));
  assert.equal(readReply('BOOST '+JSON.stringify(reply('status',{bridge:bridgeProfile(100,500,1,15,1)}))).bridge.mode,1);
});
test('bridge ranges, non-overlap, fitting and legacy replies',()=>{
  const p=bridgeProfile(150,500,1,7.5);
  assert.equal(bridgeCommand(p),'BRIDGESET 150 500 1 7.5');
  assert.deepEqual(bridgePreview(p),{width:150,deadUs:350,quietUs:350,pairs:2});
  assert.equal(bridgePreview(bridgeProfile(100,700,3,31),100,10).pairs,3);
  assert.equal(bridgePreview(p,0).pairs,0);
  for(const args of [[0,500,1,7.5],[201,500,1,7.5],[150,150,1,7.5],[150,849,1,7.5],[150,500,0,7.5],[150,500,11,7.5],[150,500,1,NaN],[150,500,1,0]])assert.throws(()=>bridgeProfile(...args));
  assert.ok(readReply('BOOST '+JSON.stringify(reply('status',{protocol:1,firmware:LEGACY_FIRMWARE,bridge:undefined}))));
  assert.equal(readReply('BOOST '+JSON.stringify(reply('status',{protocol:1,firmware:LEGACY_FIRMWARE}))).bridge,undefined);
  assert.throws(()=>readReply('BOOST '+JSON.stringify(reply('status',{bridge:undefined}))));
  assert.throws(()=>readReply('BOOST '+JSON.stringify(reply('status',{bridge:{...p,phase_start_us:100}}))));
});
class Mock {
  sent=[];closed=false;
  async open(receive){this.receive=receive;}
  emit(r){this.receive(new TextEncoder().encode('BOOST '+JSON.stringify(r)+'\n'));}
  async write(bytes){const cmd=new TextDecoder().decode(bytes).trim();this.sent.push(cmd);if(this.handler)this.handler(cmd);else this.emit(reply());}
  async close(){this.closed=true;}
}
test('unknown firmware identity is visible but connection and writes are rejected',async()=>{
  const t=new Mock(),identities=[],c=new Client({identity:r=>identities.push(r)});
  t.handler=()=>t.emit(fullReply('status',{firmware:'unknown-test'}));
  await assert.rejects(c.connect(t),/固件不匹配/);
  assert.equal(identities.at(-1).firmware,'unknown-test');
  assert.equal(c.connected,false);assert.deepEqual(t.sent,['BOOST?']);
});
test('range validation and all A levels monotonic',()=>{
  for(const hz of [1000,1001,2000,5000,10000,25000,100000,500000,1000000]){
    const p=profile(hz,.45,90);assert.equal(sample(p,0).ticks,0);
    let prev=0;for(let a=1;a<=200;a++){const s=sample(p,a);assert.ok(s.ticks>=prev&&s.ticks<2**s.bits);prev=s.ticks;}
  }
  for(const args of [[999,0,90],[1000001,0,90],[25000,90,1],[25000,0,100],[25000,NaN,90]])assert.throws(()=>profile(...args));
  assert.equal(sample(profile(1000000,.45,90),200).actual,90.625);
});
test('strict reply checks',()=>{
  assert.ok(readReply('BOOST '+JSON.stringify(reply())));
  assert.equal(readReply('BMI270 data'),null);
  for(const r of [reply('status',{firmware:'old'}),reply('status',{hz:'25000'}),reply('status',{a1_actual_pct:null}),reply('status',{a200_ticks:100}),reply('status',{bits:12})])assert.throws(()=>readReply('BOOST '+JSON.stringify(r)));
});
test('connect only queries, handles response before write settles',async()=>{
  const t=new Mock(),c=new Client();await c.connect(t);assert.deepEqual(t.sent,['BOOST?']);assert.equal(c.last.hold,true);await c.close();assert.equal(t.closed,true);
});

test('new commands resolve only their matching firmware receipts',async()=>{
  const t=new Mock(),c=new Client({timeout:500});t.handler=()=>t.emit(fullReply());await c.connect(t);
  for(const [command,message] of [['PAWSET 0','paw_settings_staged_reboot_required'],['DEFAULTSAVE','default_save_result_remains_held'],['DEFAULTLOAD','default_loaded_RAM_remains_held']]){
    t.handler=()=>{t.emit(fullReply('status'));assert.ok(c.pending,'unrelated query receipt must not resolve command');t.emit(fullReply(message));};
    assert.equal((await c.request(command)).message,message);
  }
  await c.close();
});
test('error does not reset device or send END',async()=>{
  const t=new Mock(),c=new Client();await c.connect(t);
  t.handler=()=>t.emit(reply('send_BOOSTSTOP_first',{ok:false}));
  await assert.rejects(c.request('BOOSTSET 25000 0 90'));
  assert.equal(c.connected,true);assert.deepEqual(t.sent,['BOOST?','BOOSTSET 25000 0 90']);await c.close();
});
test('timeouts invalidate state and close',async()=>{
  const t=new Mock(),c=new Client({timeout:20});await c.connect(t);t.handler=()=>{};
  await assert.rejects(c.request('BOOST?'),/超时/);assert.equal(c.connected,false);assert.equal(c.last,null);assert.ok(t.closed);
});

test('priority pause rejects interrupted command and blocks queued resume',async()=>{
 const t=new Mock(),c=new Client();await c.connect(t);
 t.handler=cmd=>{if(cmd==='BOOST?')setTimeout(()=>t.emit(reply()),10);else if(cmd==='BOOSTSTOP')t.emit(reply('held_output_off',{hold:true}));};
 const request=c.request('BOOST?'),rejected=assert.rejects(request,/暂停/);
 const stop=c.priorityStop();await assert.rejects(c.request('BOOSTRUN'),/暂停/);
 assert.equal((await stop).hold,true);await rejected;
 assert.deepEqual(t.sent,['BOOST?','BOOST?','BOOSTSTOP']);assert.equal(c.connected,true);await c.close();
});
test('close before transport microtask prevents not-yet-written command',async()=>{
 const t=new Mock(),c=new Client();await c.connect(t);
 const p=c.request('BOOSTRUN'),rejected=assert.rejects(p,/关闭/);await c.close();await rejected;
 assert.deepEqual(t.sent,['BOOST?']);
});
test('priority stop timeout closes instead of claiming paused',async()=>{
 const t=new Mock(),c=new Client({timeout:15});await c.connect(t);t.handler=()=>{};
 const p=c.request('BOOST?'),rejected=assert.rejects(p,/超时/);await assert.rejects(c.priorityStop());await rejected;assert.equal(c.connected,false);
});
test('generated current identities are writable with exact protocol and build mode',()=>{
 for(const [firmware,build_mode] of [[CONFIG_CURRENT_FIRMWARE,'production'],[CONFIG_CURRENT_BENCH_FIRMWARE,'held_key_bench']]){
  const r=fullReply('status',{firmware,protocol:RELEASE.serialProtocol,build_mode,system:systemProfile(2290,2880,300,undefined,24,15,1)});
  assert.equal(compatibility(readReply('BOOST '+JSON.stringify(r))).kind,'full');
 }
});
test('single in-flight command and unexpected message ignored',async()=>{
  const t=new Mock(),c=new Client();await c.connect(t);t.handler=()=>{};
  const pending=c.request('BOOSTSTOP');await assert.rejects(c.request('BOOSTRUN'),/上一条/);
  t.emit(reply());assert.ok(c.pending);t.emit(reply('held_output_off'));await pending;await c.close();
});
test('reboot invalidates active state',async()=>{
  const t=new Mock(),c=new Client();await c.connect(t);t.emit(reply('boot_defaults_RAM_only'));assert.equal(c.connected,false);assert.equal(c.last,null);
});
test('fragmented replies and malformed JSON',async()=>{
  const t=new Mock(),c=new Client();await c.connect(t);t.handler=()=>{};
  const pending=c.request('BOOST?'),data=new TextEncoder().encode('BOOST '+JSON.stringify(reply())+'\r\n');
  for(const byte of data)c.receive(Uint8Array.of(byte));await pending;
  c.receive(new TextEncoder().encode('BOOST {oops}\n'));assert.equal(c.connected,false);assert.equal(c.last,null);
});

test('radio aliases and discrete power match firmware encoding',()=>{
  for(const p of TX_POWERS)assert.equal(radioProfile(true,p,'板一').tx_power_dbm,p);
  assert.equal(radioCommand(radioProfile(true,9,'板一')),'RADIOSET 1 9 e69dbfe4b880');
  assert.doesNotThrow(()=>radioProfile(false,6,'一'.repeat(8)));
  assert.doesNotThrow(()=>radioProfile(false,6,'😀'));
  for(const alias of ['', '一'.repeat(9),'a'.repeat(25),'a"b','a\\b','a\nb','\ud800','\u2028'])assert.throws(()=>radioProfile(false,6,alias));
  for(const p of [-25,19,21,6.5,'6'])assert.throws(()=>radioProfile(true,p,'板一'));
  assert.throws(()=>radioProfile(1,6,'板一'));
});
test('protocol7 requires staged/active radio, v6 is read only',()=>{
  assert.equal(compatibility({protocol:6,firmware:CONFIG_V6_FIRMWARE}).kind,'readonly');
  const old=fullReply('status',{protocol:6,firmware:CONFIG_V6_FIRMWARE});delete old.radio;delete old.radio_active;
  assert.ok(readReply('BOOST '+JSON.stringify(old)));
  for(const patch of [{radio:null},{radio_active:null},{radio:{ble_console:true,tx_power_dbm:19,alias:'X'}},{usb_name_configurable:true},{tx_power_readback_dbm:21}])assert.throws(()=>readReply('BOOST '+JSON.stringify(fullReply('status',patch))));
});
test('radio readback mismatch keeps output held and never saves',async()=>{
  const sent=[],client={last:fullReply(),connected:true,async request(cmd){sent.push(cmd);return fullReply();}};
  await assert.rejects(saveAll(client,profile(25000,.45,90),bridgeProfile(150,500,1,7.5),components(),systemProfile(),radioProfile(true,9,'板一')));
  assert.ok(sent.includes('RADIOSET 1 9 e69dbfe4b880'));assert.equal(sent.at(-1),'BOOSTSTOP');assert.equal(sent.includes('CONFIGSAVE'),false);
});
test('BLE transport selects dedicated service irrespective of custom name, MTU23 writes and disconnect cleanup',async()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const writes=[],listeners=new Map();let notify=false,disconnected=false,options;
  const tx={addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),async startNotifications(){notify=true;}};
  const rx={async writeValueWithResponse(b){writes.push(b);}};
  const device={addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),gatt:{connected:true,
    async connect(){return {async getPrimaryService(uuid){assert.equal(uuid,BLE_UUIDS.service);return {async getCharacteristic(id){return id===BLE_UUIDS.rx?rx:tx;}};}};},
    disconnect(){disconnected=true;this.connected=false;}}};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{bluetooth:{async requestDevice(o){options=o;return device;}}}});
  try{
    const b=new Ble();let got,lost=false;await b.open(v=>got=v,()=>lost=true);
    assert.ok(notify);assert.deepEqual(options,{filters:[{services:[BLE_UUIDS.service]}],optionalServices:[BLE_UUIDS.service]});
    const data=new TextEncoder().encode('RADIOSET 1 9 e69dbfe4b880\n');await b.write(data);
    assert.ok(writes.every(w=>w.length<=20));assert.deepEqual(Buffer.concat(writes),Buffer.from(data));
    const raw=new Uint8Array([0,65,66,0]);listeners.get('characteristicvaluechanged')({target:{value:new DataView(raw.buffer,1,2)}});
    assert.deepEqual([...got],[65,66]);listeners.get('gattserverdisconnected')();assert.ok(lost);
    await b.close();assert.ok(disconnected);assert.equal(listeners.size,0);
  }finally{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;}
});

test('1kHz minimum and 10kHz high-duty calculations',()=>{
  assert.equal(resolution(1000),14);assert.equal(sample(profile(1000,99,99),1).ticks,16220);
  assert.equal(sample(profile(10000,99,99),1).ticks,2028);
  assert.equal(sample(profile(10000,95.862633,95.862633),1).ticks,1963);
  assert.equal(sliderBounds('frequency',{}).min,1);
  assert.throws(()=>profile(999,99,99));
});
test('v8 register telemetry required and not confused with endpoint calculation',()=>{
  const r=fullReply();assert.ok(r.a200_ticks>0);assert.equal(readReply('BOOST '+JSON.stringify(r)).pwm_output.register_ticks,0);
  assert.equal(compatibility({protocol:7,firmware:CONFIG_V7_FIRMWARE}).kind,'readonly');
  const unknown={register_ticks:-1,register_pct:-1,effective_strength:0,active:false};
  assert.ok(readReply('BOOST '+JSON.stringify(fullReply('status',{pwm_output:unknown}))));
  for(const t of [null,{...unknown,register_ticks:1024},{...unknown,register_ticks:512,register_pct:51},{...unknown,effective_strength:201}])assert.throws(()=>readReply('BOOST '+JSON.stringify(fullReply('status',{pwm_output:t}))));
});

test('raw brightness 0..255 is distinct from legacy percent and exports schema6',()=>{
 for(let n=0;n<=255;n++){
  const system=systemProfile(2290,2880,300,undefined,n);
  assert.equal(system.led_brightness,n);assert.equal(system.led_brightness_pct,undefined);
 }
 for(const n of [-1,256,1.5,null,true,''])assert.throws(()=>systemProfile(2290,2880,300,undefined,n));
 assert.throws(()=>systemProfile(2290,2880,300,50,128));
 const e=configExport({boost:profile(50000,.7,50),bridge:bridgeProfile(150,500,1,7.5),board:components(330,28.2,100),system:systemProfile(2290,2880,300,undefined,255)});
 assert.equal(e.schema_version,6);assert.equal(e.target.protocol,RELEASE.serialProtocol);assert.equal(e.config.boost.hz,50000);assert.equal(e.config.components.output_cap_uf,28.2);
});
test('parameter clear rejects old firmware and verifies both records erased without RUN',async()=>{
 const writes=[],r=fullReply('status',{firmware:CONFIG_CURRENT_FIRMWARE,protocol:RELEASE.serialProtocol,system:systemProfile(2290,2880,300,undefined,24,15,1)});
 const client={last:r,request:async cmd=>{writes.push(cmd);return {...r,hold:true,has_saved:false,defaults:{available:false,matches:false}};}};
 await clearParameters(client);assert.deepEqual(writes,['BOOSTSTOP','CONFIGCLEAR','BOOST?']);
 client.last={...r,protocol:11};writes.length=0;await assert.rejects(clearParameters(client));assert.deepEqual(writes,[]);
 client.last=r;client.request=async cmd=>{writes.push(cmd);return {...r,hold:true,has_saved:true,defaults:{available:true,matches:true}};};
 await assert.rejects(clearParameters(client));assert.ok(!writes.includes('BOOSTRUN'));
});
