import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFactoryPackage} from '../factory-package.mjs';
import {FactoryInstaller} from '../factory-installer.mjs';
import {fixture,fakeLoader,section,digest} from './factory-fixture.mjs';
import {readFileSync} from 'node:fs';

test('blank-chip page has no upgrade backup and starts with erase and boot verification unavailable',()=>{
 const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
 const page=read('usb-install.html');
 assert.doesNotMatch(page+read('usb-install-page.mjs'),/upgradeBackup|mountUpgradeBackup|backupBeforeUpgrade|exportUpgradeConfig/);
 assert.match(page,/<section id="factoryBoot"[^>]*hidden/);
 for(const id of ['factoryErase','factoryInstall','factoryVerify'])assert.match(page,new RegExp('id="'+id+'"[^>]*disabled'));
 for(const kind of ['usb','ble'])assert.match(read(kind+'-update.html'),/id="upgradeBackup"/);
});
const parse=p=>parseFactoryPackage(JSON.stringify(p));
test('factory package validates all four regions and rejects ordinary upgrade JSON',async()=>{
 const p=fixture(),v=await parse(p);assert.equal(v.parts.length,4);assert.equal(v.parts[0].bytes.length,4128);
 p.format='dogolab-c3-usb';await assert.rejects(parse(p),/普通升级JSON/);
});
for(const [label,mutate] of [
 ['chip',p=>p.chip='ESP32-C6'],['capacity',p=>p.flash_bytes*=2],['extra part',p=>p.parts.push(p.parts[0])],
 ['write NVS',p=>p.parts[2].offset=0x9000],['SHA',p=>p.parts[0].sha256='0'.repeat(64)],['MD5',p=>p.parts[0].md5='0'.repeat(32)],
 ['metadata',p=>p.partition_md5='0'.repeat(32)],['mode',p=>p.mode='held_key_bench'],
 ['table layout',p=>{const b=Buffer.from(p.parts[1].data,'base64');b.writeUInt32LE(0x8000,4);Buffer.from(digest(b.subarray(0,192),'md5'),'hex').copy(b,208);p.parts[1]=section('partitions',0x8000,b);p.partition_md5=digest(b,'md5');p.partition_sha256=digest(b);}],
 ['table internal CRC',p=>{const b=Buffer.from(p.parts[1].data,'base64');b[208]^=1;p.parts[1]=section('partitions',0x8000,b);p.partition_md5=digest(b,'md5');p.partition_sha256=digest(b);}]
])test(`reject factory ${label}`,async()=>{const p=fixture();mutate(p);await assert.rejects(parse(p));});
test('blank device inspection does not require existing layout or erase; double consent required',async()=>{
 const l=fakeLoader(),u=new FactoryInstaller(l);await u.inspect(await parse(fixture()));
 assert.ok(!l.calls.some(x=>['hash','write','erase'].includes(x[0])));
 await assert.rejects(u.install(),/确认/);assert.ok(u.ready);assert.ok(!l.calls.some(x=>x[0]==='erase'));
 await u.install({eraseConfirmed:true});assert.ok(u.verified);
 assert.equal(l.calls.filter(x=>x[0]==='erase').length,1);
 assert.deepEqual(l.calls.filter(x=>x[0]==='write'),[['write',0,false],['write',0x8000,false],['write',0x10000,false],['write',0xe000,false]]);
 assert.ok(!l.calls.some(x=>x[0]==='reboot'));await u.reboot();assert.deepEqual(l.calls.at(-1),['reboot','hard_reset']);await assert.rejects(u.install({eraseConfirmed:true}));
});
for(const [label,mutate] of [
 ['wrong chip',l=>l.chip.CHIP_NAME='ESP32-C6'],['small flash',l=>l.flash='2MB'],['large flash',l=>l.flash='8MB'],['unknown flash',l=>l.flash=undefined],
 ['secure download',l=>l.secureDownloadMode=true],['no stub',l=>l.IS_STUB=false],['secure boot',l=>l.security.flags=1],['encryption',l=>l.security.flashCryptCnt=1],
 ['security chip',l=>l.security.chipId=13],['unknown security',l=>l.security.flags=undefined]
])test(`factory preflight rejects ${label} without erasing`,async()=>{const l=fakeLoader();mutate(l);await assert.rejects(new FactoryInstaller(l).inspect(await parse(fixture())));assert.ok(!l.calls.some(x=>x[0]==='erase'||x[0]==='write'));});
for(const failure of ['erase','erase verify','write','verify','nvs','changed target','security changed'])test(`factory ${failure} never reports success or reboots`,async()=>{
 const l=fakeLoader(),u=new FactoryInstaller(l);await u.inspect(await parse(fixture()));
 if(failure==='erase')l.eraseFlash=async()=>{throw Error('erase failed');};
 if(failure==='erase verify')l.eraseFlash=async()=>{};
 if(failure==='write')l.writeFlash=async()=>{throw Error('write failed');};
 if(failure==='verify')l.writeFlash=async()=>{};
 if(failure==='nvs'){const write=l.writeFlash.bind(l);l.writeFlash=async o=>{await write(o);l.hashes.set('36864:20480','0'.repeat(32));};}
 if(failure==='changed target')l.mac=l.mac.replace(/FF$/, '00');
 if(failure==='security changed')l.security.flashCryptCnt=1;
 await assert.rejects(u.install({eraseConfirmed:true}));assert.equal(u.verified,false);await assert.rejects(u.reboot());assert.ok(!l.calls.some(x=>x[0]==='reboot'));
 if(['changed target','security changed'].includes(failure))assert.ok(!l.calls.some(x=>x[0]==='erase'));
});
