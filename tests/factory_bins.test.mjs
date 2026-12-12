import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFactoryFromBins,parseFactoryPackage,factoryDocument,FACTORY_REGIONS} from '../factory-package.mjs';
import {FactoryInstaller} from '../factory-installer.mjs';
import {fixture,fakeLoader} from './factory-fixture.mjs';
const inputs=()=>Object.fromEntries(fixture().parts.map(p=>[p.name,new Uint8Array(Buffer.from(p.data,'base64'))]));
test('four BINs generate a complete round-trippable factory package with fixed addresses',async()=>{
 const bins=inputs(),pkg=await buildFactoryFromBins(bins),parsed=await parseFactoryPackage(JSON.stringify(factoryDocument(pkg)));
 assert.equal(parsed.version,fixture().version);assert.equal(parsed.mode,'production');
 assert.deepEqual(parsed.parts.map(p=>[p.name,p.offset]),FACTORY_REGIONS.map(p=>[p.name,p.offset]));
 bins.application[0]=0;assert.equal(parsed.parts[2].bytes[0],233);
});
test('missing, oversized, wrong slots, corrupt image/table/selector fail without fallback',async()=>{
 for(const mutate of [b=>delete b.application,b=>b.bootloader=new Uint8Array(0x8001),b=>[b.bootloader,b.application]=[b.application,b.bootloader],b=>b.application[0]=0,b=>b.bootloader[50]^=1,b=>b.partitions[208]^=1,b=>b['ota-selector'][0]^=1]){
  const b=inputs();mutate(b);await assert.rejects(buildFactoryFromBins(b));
 }
});
test('ArrayBuffers work, without inferring any missing firmware',async()=>{
 const b=Object.fromEntries(Object.entries(inputs()).map(([k,v])=>[k,v.buffer]));assert.equal((await buildFactoryFromBins(b)).parts.length,4);
 await assert.rejects(buildFactoryFromBins({application:b.application}),/缺少/);
});
test('BIN-built package uses existing check, consent, erase and readback workflow',async()=>{
 const pkg=await buildFactoryFromBins(inputs()),loader=fakeLoader(),installer=new FactoryInstaller(loader);
 await installer.inspect(pkg);assert.ok(!loader.calls.some(c=>['erase','write'].includes(c[0])));
 await assert.rejects(installer.install(),/确认/);await installer.install({eraseConfirmed:true});
 assert.ok(installer.verified);assert.deepEqual(loader.calls.filter(c=>c[0]==='write').map(c=>c[1]),[0,0x8000,0x10000,0xe000]);
 assert.ok(!loader.calls.some(c=>c[0]==='reboot'));
});
