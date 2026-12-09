import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseRawBin,md5,packageDocument,readFirmwareFile} from '../raw-firmware.mjs';
const version='2026-12-09-full-config-17-ble5-dglab3';
function seal(b){let c=239;for(const v of b.subarray(32,256))c^=v;b[271]=c;b.set(createHash('sha256').update(b.subarray(0,272)).digest(),272);return b;}
function fixture(){
 const b=new Uint8Array(304),v=new DataView(b.buffer);b[0]=233;b[1]=1;b[12]=5;b[23]=1;
 v.setUint32(24,0x3c000020,true);v.setUint32(28,224,true);v.setUint32(32,0xabcd5432,true);
 b.set(new TextEncoder().encode(version),64);return seal(b);
}
test('MD5 agrees with Node for RFC text and block boundaries',()=>{
 for(const text of ['','a','abc','message digest','abcdefghijklmnopqrstuvwxyz'])assert.equal(md5(new TextEncoder().encode(text)),createHash('md5').update(text).digest('hex'));
 for(const n of [55,56,63,64,65,127,128,8192,100000]){
  const b=Uint8Array.from({length:n},(_,i)=>i%251);assert.equal(md5(b),createHash('md5').update(b).digest('hex'));
 }
});
test('raw application validates internal checksum/hash and identifies mode',async()=>{
 const b=fixture(),r=await parseRawBin(b);
 assert.equal(r.version,version);assert.equal(r.mode,'production');assert.equal(r.parts[0].size,b.length);
 assert.equal(r.parts[0].md5,createHash('md5').update(b).digest('hex'));
 assert.equal(r.parts[0].sha256,createHash('sha256').update(b).digest('hex'));
 b.fill(0);assert.equal(r.parts[0].bytes[0],233);
 assert.throws(()=>packageDocument(r),/模板/);
});
for(const [label,change] of [
 ['ELF',b=>b.set([127,69,76,70])],['chip',b=>b[12]=13],['bootloader',b=>b.fill(0,32,36)],
 ['segments',b=>b[1]=0],['oversized segment',b=>new DataView(b.buffer).setUint32(28,0xfffffff0,true)],
 ['checksum',b=>b[271]^=1],['hash',b=>b[303]^=1],['no hash',b=>b[23]=0],
 ['version absent',b=>{b.fill(0,64,128);seal(b);}],
 ['ambiguous versions',b=>{b.set(new TextEncoder().encode(version.replace('full','bench')),160);seal(b);}]
])test(`reject raw ${label}`,async()=>{const b=fixture();change(b);await assert.rejects(parseRawBin(b));});
test('reject truncated or concatenated images',async()=>{
 const b=fixture();await assert.rejects(parseRawBin(b.slice(0,-16)));
 const joined=new Uint8Array(b.length+16);joined.set(b);await assert.rejects(parseRawBin(joined));
});
test('file selection accepts uppercase BIN, refuses ELF and oversize before read',async()=>{
 const b=fixture();assert.equal((await readFirmwareFile({name:'FW.BIN',size:b.length,arrayBuffer:async()=>b.buffer})).version,version);
 await assert.rejects(readFirmwareFile({name:'firmware.elf',size:100}),/ELF/);
 await assert.rejects(readFirmwareFile({name:'large.bin',size:3000000}),/过大/);
});
