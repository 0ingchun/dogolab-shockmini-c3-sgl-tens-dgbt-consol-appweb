import test from 'node:test';import assert from 'node:assert/strict';import {createHmac,createHash} from 'node:crypto';
import {BleOta,authDigest,status} from '../ble-ota.mjs';
const key='ab'.repeat(32),nonce=new Uint8Array(32).fill(7),bytes=new Uint8Array(512).fill(0x33),sha=createHash('sha256').update(bytes).digest('hex');
const pkg={version:'2026-12-08-full-config-13-ble5-dglab3',parts:[{bytes,size:512,sha256:sha}]};
test('HMAC binds nonce, little-endian size and exact image SHA',async()=>{
 const input=Buffer.alloc(68);input.set(nonce);input.writeUInt32LE(512,32);input.set(Buffer.from(sha,'hex'),36);
 assert.equal(await authDigest(key,nonce,512,sha),createHmac('sha256',Buffer.from(key,'hex')).update(input).digest('hex'));
 assert.notEqual(await authDigest(key,nonce,513,sha),await authDigest(key,nonce,512,sha));
 await assert.rejects(authDigest('bad',nonce,512,sha));
});
function fake(payload=240,protocol=2){
 const f={state:0,error:0,offset:0,seq:0,commands:[],packets:[],reboot:false,auth:0,battery:100,gate:true,clear:false};let buffer='';
 const view=()=>{const v=new DataView(new ArrayBuffer(20));v.setUint8(0,protocol);v.setUint8(1,f.state);v.setUint8(2,f.error);v.setUint8(3,f.auth);v.setUint32(4,f.offset,true);v.setUint32(8,512,true);v.setUint16(12,payload,true);v.setUint32(16,f.seq,true);return v;};
 f.chars={info:{readValue:async()=>new TextEncoder().encode(JSON.stringify({ota_protocol:protocol,key_ready:protocol===2,slot_size:1310720}))},
 nonce:{readValue:async()=>new DataView(nonce.buffer)},status:{readValue:async()=>view()},
 control:{writeValueWithResponse:async data=>{buffer+=new TextDecoder().decode(data);if(!buffer.endsWith('\n'))return;const cmd=buffer.trim();buffer='';f.commands.push(cmd);f.seq++;
  if(cmd==='HELLO'){f.state=1;f.error=0;f.gate=true;f.clear=false;}else if(cmd.startsWith('OPTIONS ')){f.gate=cmd.split(' ')[1]==='1';f.clear=cmd.split(' ')[2]==='1';}else if(cmd.startsWith('PLAN ')){f.state=protocol===3?3:2;f.auth=protocol===3?1:0;}else if(cmd.startsWith('AUTH ')){assert.equal(cmd.slice(5),await authDigest(key,nonce,512,sha));f.auth=1;f.state=3;}
  else if(cmd==='PREPARE'){if(protocol===3&&f.gate&&f.battery<=50){f.error=14;f.state=6;}else{f.state=8;f.prepared=true;}}else if(cmd==='START'){f.state=f.prepared?4:6;f.error=f.prepared?0:13;}else if(cmd==='END'){f.state=5;f.error=f.failHash?8:0;}
  else if(cmd==='CANCEL')f.state=0;else if(cmd==='REBOOT'){f.state=7;f.reboot=true;}
 }},data:{writeValueWithResponse:async data=>{if(f.failWrite)throw Error('disconnected');const offset=new DataView(data.buffer,data.byteOffset,data.byteLength).getUint32(0,true);assert.equal(offset,f.offset);assert.ok(data.length<=payload+4);f.packets.push(data);f.offset+=data.length-4;f.seq++;}}};return f;
}
for(const mtu of [16,240])test(`upload exact ordered bytes, payload ${mtu}, no implicit reboot`,async()=>{
 const f=fake(mtu),o=new BleOta(f.chars);await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});assert.equal(f.packets.length,0);await o.prepare();assert.equal(f.state,8);await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});
 await o.upload();assert.equal(f.offset,512);assert.equal(o.ready,true);assert.equal(f.reboot,false);
 assert.deepEqual(Buffer.concat(f.packets.map(p=>Buffer.from(p.subarray(4)))),Buffer.from(bytes));
 await o.reboot();assert.equal(f.reboot,true);
});
test('cancel between packets never commits',async()=>{const f=fake(),o=new BleOta(f.chars);await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});await o.prepare();await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});await assert.rejects(o.upload(()=>o.cancel()),/取消/);assert.equal(f.state,0);assert.equal(f.reboot,false);assert.equal(o.ready,false);});
for(const error of ['write','hash'])test(`${error} failure cannot reboot`,async()=>{const f=fake(),o=new BleOta(f.chars);await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});await o.prepare();await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});f.failWrite=error==='write';f.failHash=error==='hash';await assert.rejects(o.upload());await assert.rejects(o.reboot());assert.equal(f.reboot,false);});
test('old image rejected before any command',async()=>{const f=fake(),o=new BleOta(f.chars);await assert.rejects(o.authorize({...pkg,version:pkg.version.replace('13','12')},key));assert.deepEqual(f.commands,[]);});
test('START without PREPARE rejected',async()=>{const f=fake(),o=new BleOta(f.chars);await o.authorize(pkg,key,{requireBattery:false,clearParameters:false});await assert.rejects(o.upload(),/预擦除/);assert.equal(f.packets.length,0);});
test('old protocol rejected',()=>{const v=new DataView(new ArrayBuffer(20));v.setUint8(0,1);assert.throws(()=>status(v),/OTA 2/);});
test('new HELLO can clear prior failure',async()=>{const f=fake();f.error=10;f.state=6;await new BleOta(f.chars).authorize(pkg,key,{requireBattery:false,clearParameters:false});assert.equal(f.state,3);});
test('reject malformed status',()=>{assert.throws(()=>status(new DataView(new ArrayBuffer(19))));});

const pkg3={...pkg,version:'2026-12-09-full-config-16-ble5-dglab3'};
test('OTA3 keyless uses default battery gate and explicit clear flag, no AUTH/nonce',async()=>{
 const f=fake(240,3),o=new BleOta(f.chars);f.chars.nonce.readValue=()=>{throw Error('must not read nonce');};
 await o.authorize(pkg3,'');assert.equal(f.gate,true);assert.equal(f.clear,false);
 assert.ok(f.commands.includes('OPTIONS 1 0'));assert.ok(!f.commands.some(c=>c.startsWith('AUTH')));
 await o.prepare();await o.authorize(pkg3,'',{requireBattery:true,clearParameters:true});
 assert.ok(f.commands.includes('OPTIONS 1 1'));await o.upload();await o.reboot();assert.ok(f.reboot);
});
test('OTA3 battery exactly50 denied, 51 accepted, explicit opt out accepted',async()=>{
 for(const [battery,gate,pass] of [[50,true,false],[0,true,false],[51,true,true],[100,true,true],[0,false,true]]){
  const f=fake(16,3),o=new BleOta(f.chars);f.battery=battery;
  await o.authorize(pkg3,'',{requireBattery:gate,clearParameters:false});
  if(pass)await o.prepare();else await assert.rejects(o.prepare(),/电量/);
  assert.equal(f.packets.length,0);assert.equal(f.reboot,false);
 }
});
test('legacy migration requires explicit opts and existing key; keyless never downgrades',async()=>{
 const f=fake(),o=new BleOta(f.chars);
 await assert.rejects(o.authorize(pkg3,''),/旧版OTA 2/);
 await assert.rejects(o.authorize(pkg3,key),/电量门槛/);
 await o.authorize(pkg3,key,{requireBattery:false,clearParameters:false});assert.equal(f.state,3);
 const n=new BleOta(fake(240,3).chars);await assert.rejects(n.authorize(pkg,''),/降级/);
});
