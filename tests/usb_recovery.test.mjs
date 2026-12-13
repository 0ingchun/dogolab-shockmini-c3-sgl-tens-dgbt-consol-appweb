import test from 'node:test';
import assert from 'node:assert/strict';
import {rebootVerified,releaseDownload,bootSummary,bootVersion,c3ResetConstructors,startupHint} from '../usb-recovery.mjs';

test('factory boot verification only needs running version, never saved configuration',()=>{
 const status={ok:true,message:'status',firmware:'new'};
 assert.equal(bootVersion(status,'new'),'新固件启动已确认：new');
 assert.throws(()=>bootVersion(status,'different'));
});
import {readDeviceConfig} from '../upgrade-backup.mjs';
import {Usb} from '../serial.mjs';
import {backupReply} from './backup-fixture.mjs';

test('native reset asserts then releases RTS with DTR low, without trailing DTR calls',async()=>{
 const calls=[],device={getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),async setSignals(s){calls.push(s);}};
 await c3ResetConstructors.hardReset({device,setRTS(){throw Error('must not use trailing-DTR wrapper');}}).reset();
 assert.deepEqual(calls,[{dataTerminalReady:false,requestToSend:true},{dataTerminalReady:false,requestToSend:false}]);
});
test('native reset rejects other USB devices and propagates endpoint loss for boot verification',async()=>{
 await assert.rejects(c3ResetConstructors.hardReset({device:{getInfo:()=>({})}}).reset());
 let calls=0;await assert.rejects(c3ResetConstructors.hardReset({device:{getInfo:()=>({usbVendorId:0x303a,usbProductId:0x1001}),async setSignals(){if(++calls===2)throw Error('endpoint gone');}}}).reset(),/endpoint gone/);assert.equal(calls,2);
});

test('reset failure preserves write verification and releases the old handle',async()=>{
 const events=[],updater={verified:true,async reboot(){events.push('reset');throw new DOMException('Failed to set control signals.','NetworkError');}};
 const r=await rebootVerified(updater,{async disconnect(){events.push('close');}});
 assert.deepEqual(events,['reset','close']);assert.equal(updater.verified,true);assert.equal(r.bootVerified,false);assert.equal(r.resetAcknowledged,false);assert.match(r.warning,/control signals/);
});
test('successful reset is still not proof of boot',async()=>{
 const r=await rebootVerified({verified:true,async reboot(){}},{async disconnect(){}});
 assert.equal(r.resetAcknowledged,true);assert.equal(r.bootVerified,false);assert.equal(r.warning,'');
 assert.match(startupHint('held_key_bench'),/继续按住/);assert.match(startupHint('production'),/松开/);
});
test('unverified images never reset; cleanup errors do not rewrite verified flash state',async()=>{
 let called=false;await assert.rejects(rebootVerified({verified:false,async reboot(){called=true;}},{async disconnect(){called=true;}}));assert.equal(called,false);
 const r=await rebootVerified({verified:true,async reboot(){}},{async disconnect(){throw Error('gone');}});assert.match(r.warning,/gone/);assert.equal(r.resetAcknowledged,true);
});
test('reset/close timeout releases UI with an explicit uncertainty, never retries',async()=>{
 let resets=0,closes=0;const r=await rebootVerified({verified:true,reboot(){resets++;return new Promise(()=>{});}},{disconnect(){closes++;return new Promise(()=>{});}},{timeout:10});
 assert.equal(resets,1);assert.equal(closes,1);assert.match(r.warning,/超时/);assert.equal(r.bootVerified,false);assert.equal(await releaseDownload(null),'');
});
test('fresh version readback must match immutable written target; no clearing',()=>{
 const r=backupReply();assert.match(bootSummary(r,r.firmware),/启动已确认/);assert.match(bootSummary(r,r.firmware),/只读取/);
 for(const patch of [{firmware:'old'},{ok:false},{message:'saved_waiting_for_new_App_frame'}])assert.throws(()=>bootSummary({...r,...patch},r.firmware));
});
test('native USB signal failure can continue only with a valid protocol handshake',async()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serial:{}}});
 try{
  for(const variant of ['valid','bad-reply','other-chip','security']){
   let receive,closed=0,writes=0;const warnings=[];
   const p={getInfo:()=>({usbVendorId:variant==='other-chip'?1:0x303a,usbProductId:0x1001}),
    async open(){this.readable=new ReadableStream({start(c){receive=c;}});this.writable=new WritableStream({write(){writes++;receive.enqueue(new TextEncoder().encode('BOOST '+JSON.stringify(backupReply(variant==='bad-reply'?{firmware:'wrong'}:{}))+'\n'));}});},
    async setSignals(){throw new DOMException('Failed to set control signals.',variant==='security'?'SecurityError':'NetworkError');},async close(){closed++;}};
   const result=readDeviceConfig(new Usb({port:p,onWarning:s=>warnings.push(s)}));
   if(variant==='valid'){const data=await result;assert.equal(data.device_identity.firmware,backupReply().firmware);assert.equal(warnings.length,1);}
   else await assert.rejects(result);
   assert.equal(closed,1);assert.equal(writes,['valid','bad-reply'].includes(variant)?1:0);
  }
 }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});
