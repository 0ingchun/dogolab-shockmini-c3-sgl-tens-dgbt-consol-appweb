import test from 'node:test';
import assert from 'node:assert/strict';
import {RELEASE,supportsShutdown,supportsReferenceBridge,supportedFirmwareText,compatibility} from '../model.mjs';
import {shutdownDevice} from '../save.mjs';
const current={protocol:RELEASE.serialProtocol,firmware:RELEASE.bench};

test('all verified config19 through previous release retain known capabilities',()=>{
 const revisionNow=Number(RELEASE.bench.match(/config-(\d+)/)[1]);
 for(let revision=19;revision<revisionNow;revision++)for(const mode of ['full','bench']) {
  const previous={protocol:13,firmware:`2026-12-${revision>=35?'12':'11'}-${mode}-config-${revision}-ble5-dglab3`,bridge:{reference_profile:1}};
  assert.equal(compatibility(previous).kind,'full');assert.ok(supportsShutdown(previous));
  assert.ok(supportsReferenceBridge(previous));
  assert.equal(supportsReferenceBridge({...previous,bridge:{}}),false);
  assert.equal(supportsShutdown({...previous,protocol:12}),false);
 }
});
test('supported versions are available without device; both build modes named',()=>{
 for(const v of [RELEASE.production,RELEASE.bench,'config-10–34','config-35','config-34','config-19','config-26','config-27','config-29','config-30','config-31','config-32','imu_debug_supported=true'])assert.ok(supportedFirmwareText().includes(v));
 assert.ok(supportsShutdown(current));assert.ok(!supportsShutdown(null));
 const old={protocol:13,firmware:'2026-12-10-full-config-18-ble5-dglab3'};
 assert.equal(compatibility(old).kind,'full');assert.equal(supportsShutdown(old),false);
 assert.equal(supportsShutdown({...current,firmware:'unknown'}),false);
});
test('shutdown stops, validates ACK, closes; never resumes or saves',async()=>{
 const writes=[];let closed=false;
 const c={last:current,async request(s){writes.push(s);return {ok:true,hold:true,message:s==='DEVICESHUTDOWN'?'device_shutdown_scheduled':'held_output_off'};},async close(){closed=true;}};
 await shutdownDevice(c);assert.deepEqual(writes,['BOOSTSTOP','DEVICESHUTDOWN']);assert.ok(closed);
});
test('shutdown refuses old firmware, failed STOP and failed acknowledgement',async()=>{
 for(const scenario of ['old','stop','ack']){
  const writes=[];let closed=false;
  const c={last:scenario==='old'?{...current,firmware:'unknown'}:current,
   async request(s){writes.push(s);return {ok:true,hold:scenario!=='stop',message:'wrong'};},async close(){closed=true;}};
  await assert.rejects(shutdownDevice(c));assert.equal(closed,false);
  assert.equal(writes.length,scenario==='old'?0:scenario==='stop'?1:2);
 }
});
