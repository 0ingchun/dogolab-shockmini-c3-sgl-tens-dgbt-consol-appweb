import test from 'node:test';
import assert from 'node:assert/strict';
import {discardChanges} from '../save.mjs';
import {supportsConfigReload,RELEASE} from '../model.mjs';
import {Client} from '../serial.mjs';
import {backupReply} from './backup-fixture.mjs';
function mock({hold=false,saved=true,fail=''}={}){
  const target=backupReply({config_reload_supported:true,has_saved:saved,persistent:saved});
  let r={...structuredClone(target),end_pct:55,hold,persistent:false};const writes=[];
  const client={last:r,connected:true,async request(cmd){
    writes.push(cmd);if(cmd===fail)throw Error('simulated failure');
    if(cmd==='BOOSTSTOP')r.hold=true;
    if(cmd==='CONFIGLOAD')r={...structuredClone(target),hold:true,message:saved?'saved_config_loaded_RAM_remains_held':'factory_config_loaded_RAM_remains_held'};
    if(cmd==='BOOSTRUN')r.hold=false;
    client.last=structuredClone(r);return client.last;
  }};
  return {client,writes};
}
test('discard restores saved or factory values and preserves manual pause; never saves/reboots',async()=>{
  for(const hold of [false,true])for(const saved of [false,true]){
    const {client,writes}=mock({hold,saved});const r=await discardChanges(client);
    assert.equal(r.end_pct,65);assert.equal(r.hold,hold);assert.equal(r.has_saved,saved);
    assert.deepEqual(writes,['BOOST?','BOOSTSTOP','CONFIGLOAD','BOOST?',...(!hold?['BOOSTRUN']:[]),'BOOST?']);
    assert.ok(r.defaults.available);
  }
});
test('old firmware and missing/invalid capability cannot issue reload commands',async()=>{
  for(const extra of [{firmware:'2026-12-11-full-config-24-ble5-dglab3',config_reload_supported:false},{config_reload_supported:undefined},{config_reload_supported:'true'},{firmware:'unknown'}]){
    const {client,writes}=mock();Object.assign(client.last,extra);assert.equal(supportsConfigReload(client.last),false);
    await assert.rejects(discardChanges(client));assert.deepEqual(writes,[]);
  }
});
test('load/run failure keeps output held and cannot persist or erase',async()=>{
  for(const fail of ['CONFIGLOAD','BOOSTRUN']){
    const {client,writes}=mock({fail});await assert.rejects(discardChanges(client),/simulated failure/);
    assert.equal(writes.at(-1),'BOOSTSTOP');assert.equal(client.last.hold,true);
    assert.ok(!writes.some(x=>/SAVE|CLEAR|RESTART|DEFAULT/.test(x)));
  }
});
test('mismatched saved readback never resumes and is not presented as successful discard',async()=>{
  for(const field of ['persistent','has_saved','hold','defaults']){
    const {client,writes}=mock();const request=client.request;let loaded=false;
    client.request=async cmd=>{const r=await request(cmd);if(cmd==='CONFIGLOAD')loaded=true;
      if(loaded&&cmd==='BOOST?')r[field]=field==='defaults'?{available:false}:false;return r;};
    await assert.rejects(discardChanges(client));assert.equal(writes.at(-1),'BOOSTSTOP');assert.ok(!writes.includes('BOOSTRUN'));
  }
});
test('transport accepts both reload receipts and ignores unrelated status',async()=>{
  let receive,reply='status';const state=backupReply({firmware:RELEASE.production,config_reload_supported:true});
  const transport={async open(fn){receive=fn;},async close(){},async write(){
    const send=message=>receive(new TextEncoder().encode('BOOST '+JSON.stringify({...state,message})+'\n'));
    send('status');if(reply!=='status'){assert.ok(client.pending);send(reply);}
  }};
  const client=new Client({timeout:500});await client.connect(transport);
  for(const message of ['saved_config_loaded_RAM_remains_held','factory_config_loaded_RAM_remains_held']){
    reply=message;assert.equal((await client.request('CONFIGLOAD')).message,message);
  }
  await client.close();
});
