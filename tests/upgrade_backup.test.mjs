import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceConfigExport,readDeviceConfig} from '../upgrade-backup.mjs';
import {Ble,BLE_UUIDS,Usb} from '../serial.mjs';
import {backupReply} from './backup-fixture.mjs';

test('device export uses live RAM including false/zero settings, not defaults',()=>{
  const r=backupReply(),data=deviceConfigExport(r);
  assert.equal(data.source,'device_readback');assert.equal(data.config.system.boot_timeout_s,0);
  assert.equal(data.config.paw.enabled,false);assert.equal(data.config.radio.alias,'Demo board');
  assert.equal(data.config.bridge.mode,2);assert.equal(data.config.boost.end_pct,65);
  assert.equal(data.verification.matches_last_readback,true);assert.equal(data.verification.saved_at_last_readback,false);
  assert.equal(data.device_identity.firmware,r.firmware);assert.match(data.verification.note,/当前RAM/);
});
test('backup excludes unknown raw fields, secrets, pairing, default backup and output state',()=>{
  const data=deviceConfigExport(backupReply({ota_key:'secret',binding:'private',defaults:{available:true,matches:false,secret:'baseline'}}));
  const text=JSON.stringify(data);for(const s of ['secret','private','baseline','AA:BB','pwm_output'])assert.ok(!text.includes(s));
  assert.equal(data.config.system.led_brightness,24);
});
test('partial, incompatible or rejected status cannot produce a misleading backup',()=>{
  for(const patch of [{firmware:'unknown'},{ok:false},{system:null},{radio:null},{paw:null},{components:null},{message:'not_status'},{system:{battery_empty_adc:2000}}]){
    assert.throws(()=>deviceConfigExport(backupReply(patch)));
  }
});
test('read-only export queries once and closes without stop, save, clear or reset',async()=>{
  const commands=[];let closed=false,receive;
  const t={async open(fn){receive=fn;},async write(b){commands.push(new TextDecoder().decode(b).trim());receive(new TextEncoder().encode('BOOST '+JSON.stringify(backupReply())+'\n'));},async close(){closed=true;}};
  const data=await readDeviceConfig(t);assert.equal(data.config.components.inductor_uh,330);assert.ok(closed);assert.deepEqual(commands,['BOOST?']);
});
test('failed read closes and never returns a backup',async()=>{
  let closed=false;
  await assert.rejects(readDeviceConfig({async open(){throw Error('missing device');},async close(){closed=true;}}),/missing device/);assert.ok(closed);
});
test('BLE borrowed session removes listeners and notifications without disconnecting OTA',async()=>{
  const events=[],tx={addEventListener(){},removeEventListener(){events.push('remove');},async startNotifications(){events.push('start');},async stopNotifications(){events.push('stop');}};
  const device={addEventListener(){},removeEventListener(){events.push('lost-remove');},gatt:{connected:true,async connect(){return {async getPrimaryService(id){assert.equal(id,BLE_UUIDS.service);return {async getCharacteristic(id){return id===BLE_UUIDS.tx?tx:{};}};}};},disconnect(){events.push('disconnect');}}};
  const b=new Ble({device,disconnectOnClose:false});
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{bluetooth:{async requestDevice(){throw Error('must reuse selected device');}}}});
  try{
    await b.open(()=>{},()=>{});await b.close();assert.deepEqual(events,['start','remove','lost-remove','stop']);
    const owned=new Ble({device});await owned.open(()=>{},()=>{});await owned.close();assert.equal(events.at(-1),'disconnect');
  }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});
test('USB reuses the selected physical port and fully closes before bootloader handoff',async()=>{
  const events=[];
  const port={async open(){events.push('open');},async setSignals(){events.push('signals');},readable:new ReadableStream({}),writable:new WritableStream({}),async close(){events.push('close');}};
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serial:{async requestPort(){throw Error('must not prompt for second port');}}}});
  try{const usb=new Usb({port});await usb.open(()=>{},()=>{});await usb.close();assert.equal(events.at(-1),'close');assert.equal(port.readable.locked,false);assert.equal(port.writable.locked,false);}
  finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});
