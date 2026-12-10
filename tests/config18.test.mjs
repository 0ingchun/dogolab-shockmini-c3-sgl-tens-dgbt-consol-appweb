import test from 'node:test';
import assert from 'node:assert/strict';
import {systemProfile,profile,bridgeProfile,components,radioProfile,RELEASE,compatibility} from '../model.mjs';
import {applyAll,restartDevice,restoreDefault} from '../save.mjs';
import {configExport} from '../config-file.mjs';
import {BOOST_PRESETS} from '../boost-presets.mjs';
const system=()=>systemProfile(2290,2880,0,undefined,24,15,1);
const state=()=>({protocol:13,firmware:RELEASE.bench,hz:50000,start_pct:.5,end_pct:65,hold:false,
 bridge:bridgeProfile(150,500,1,7.5),components:components(330,4.7,0),system:system(),radio:radioProfile(),paw:{enabled:true},defaults:{available:true,matches:true}});
test('threshold boundary semantics and zero timeout',()=>{
 assert.equal(system().boot_timeout_s,0);assert.equal(system().battery_shutdown_pct,1);
 assert.equal(systemProfile(2290,2880,0,undefined,24,1,0).battery_shutdown_pct,0);
 for(const [w,s] of [[0,0],[15,15],[101,1],[15,-1],[15,1.5],['',0],[true,0]])assert.throws(()=>systemProfile(2290,2880,0,undefined,24,w,s));
});
test('config18 sends thresholds; old client command compatibility preserved',async()=>{
 const r=state(),writes=[];
 const client={last:r,connected:true,async request(c){writes.push(c);if(c==='BOOSTSTOP')r.hold=true;if(c==='BOOSTRUN')r.hold=false;return r;}};
 await applyAll(client,profile(50000,.5,65),r.bridge,r.components,r.system,r.radio,true);
 assert.ok(writes.includes('SYSTEMSET 2290 2880 0 24 15 1'));assert.equal(r.hold,false);
 const exported=configExport({boost:profile(50000,.5,65),bridge:r.bridge,board:r.components,system:r.system,radio:r.radio});
 assert.equal(exported.schema_version,7);assert.equal(exported.config.system.battery_warning_pct,15);
});
test('restart requires supported target, stops before request and closes after ACK',async()=>{
 const writes=[],r=state();let closed=false;
 const c={last:r,async request(command){writes.push(command);return {...r,hold:true,message:command==='DEVICERESTART'?'device_restart_scheduled':'held_output_off'};},async close(){closed=true;}};
 await restartDevice(c);assert.deepEqual(writes,['BOOSTSTOP','DEVICERESTART']);assert.ok(closed);
 c.last={...r,protocol:12};writes.length=0;await assert.rejects(restartDevice(c));assert.equal(writes.length,0);
});
test('restore never saves; resumes only after verified default snapshot',async()=>{
 const r=state(),writes=[];
 const c={last:r,connected:true,async request(command){writes.push(command);if(command==='BOOSTSTOP')r.hold=true;if(command==='BOOSTRUN')r.hold=false;return r;}};
 assert.equal((await restoreDefault(c)).hold,false);assert.deepEqual(writes,['BOOSTSTOP','DEFAULTLOAD','BOOSTRUN','BOOST?']);
});
test('user supplied component units and voltages remain explicit',()=>{
 assert.deepEqual(BOOST_PRESETS.l330,{hz:50000,first:.5,last:65,inductor_uh:330,output_cap_uf:4.7,unit:'uH',voltage:41});
 assert.equal(BOOST_PRESETS.l220m.inductor_uh,220000);assert.equal(BOOST_PRESETS.l220m.hz,16000);assert.equal(BOOST_PRESETS.l220m.last,94);
 assert.equal(compatibility(state()).kind,'full');
});
