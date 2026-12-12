import test from 'node:test';import assert from 'node:assert/strict';
import {decodeRecord,validateBundle,captureFullBackup,restoreFullBackup} from '../full-backup.mjs';
import {backupReply} from './backup-fixture.mjs';
const fw=backupReply({backup_supported:true});
function record(imu=false){const b=new ArrayBuffer(imu?56:104),v=new DataView(b),put=(i,x)=>v.setUint32(i*4,x,true),f=(i,x)=>v.setFloat32(i*4,x,true);
  if(imu){[0x494d5531,1,8,2000,100,200].forEach((x,i)=>put(i,x));f(6,.98);}
  else{[0x43423344,7,50000].forEach((x,i)=>put(i,x));f(3,.5);f(4,65);put(5,150);put(6,500);put(7,1);f(8,7.5);put(9,2);put(13,2290);put(14,2880);put(15,300);put(16,1);put(17,30);new Uint8Array(b).set(new TextEncoder().encode('Demo'),72);put(24,1|(24<<8)|(15<<16)|(1<<24));}
  let h=2166136261;for(const x of new Uint8Array(b).slice(0,-4))h=Math.imul(h^x,16777619)>>>0;put(b.byteLength/4-1,h);return Buffer.from(b).toString('hex');}
const absent={absent:''};
function bundle(){return {format:'dogolab-c3-complete-config',schema_version:1,target:'dogolab-c3',device_id:'aabbccddeeff',records:[record(),record(),absent,record(true),record(true)]};}
function fake(){const data=bundle(),commands=[];let slot,hex;return {last:fw,data,commands,connected:true,async request(cmd){commands.push(cmd);const [op,a,b]=cmd.split(' ');
  if(op==='BACKUP?')return {ok:true,message:'snapshot',schema:1,firmware:fw.firmware,device_id:data.device_id,records:structuredClone(data.records)};
  if(op==='BOOSTSTOP')return {hold:true};if(op==='BACKBEGIN'){slot=Number(a);hex='';return {slot,offset:0};}if(op==='BACKPUT'){hex+=b;return {slot,offset:hex.length/2};}
  if(op==='BACKCOMMIT'){data.records[slot]=hex||absent;return {slot};}if(op==='BACKCANCEL')return {};throw Error(cmd);
}};}
test('decode complete records and absent baseline without float rounding',()=>{const b=bundle();const {decoded}=validateBundle(b);assert.equal(decoded[0].boost.end_pct,65);assert.equal(decoded[3].alpha,Math.fround(.98));assert.equal(decoded[2],null);});
test('reject checksum, wrong lengths, wrong type and schema',()=>{for(const mutate of [b=>b.schema_version=2,b=>b.target='c6',b=>b.records[1]='aa',b=>b.records[3]=b.records[0],b=>b.records[0]='00'+b.records[0].slice(2),b=>b.records[0]=absent]){const b=bundle();mutate(b);assert.throws(()=>validateBundle(b));}});
test('invalid unselected record rejects before any command',async()=>{const c=fake(),b=bundle();b.records[4]='bad';await assert.rejects(restoreFullBackup(c,b,{slots:[1]}));assert.deepEqual(c.commands,[]);});
test('cross-board import rejected before STOP or write',async()=>{const c=fake(),b=bundle();b.device_id='112233445566';await assert.rejects(restoreFullBackup(c,b),/另一块/);assert.deepEqual(c.commands,['BACKUP?']);});
test('capture never stops or writes',async()=>{const c=fake();await captureFullBackup(c);assert.deepEqual(c.commands,['BACKUP?']);});
test('selected restore verifies readback and never resumes/reboots',async()=>{const c=fake(),b=bundle(),r=await restoreFullBackup(c,b,{slots:[2,4]});assert.deepEqual(r.done,[2,4]);assert.ok(c.commands.includes('BACKBEGIN 2 0'));assert.ok(c.commands.every(x=>!['BOOSTRUN','CONFIGSAVE','DEVICERESTART'].includes(x)));assert.equal(c.data.records[1],b.records[1]);});
test('all selected records restored with <=95 byte command frames',async()=>{const c=fake();await restoreFullBackup(c,bundle());assert.ok(c.commands.every(x=>x.length<96));});
test('failed second write reports first success without automatic retry',async()=>{const c=fake(),request=c.request.bind(c);let commits=0;c.request=cmd=>{if(cmd==='BACKCOMMIT'&&++commits===2)throw Error('Flash error');return request(cmd);};await assert.rejects(restoreFullBackup(c,bundle()),/已确认恢复：开机保存调参/);assert.equal(commits,2);assert.equal(c.commands.at(-1),'BACKCANCEL');});
test('current value source can be saved explicitly',async()=>{const c=fake(),b=bundle();b.records[1]=absent;b.records[4]=absent;await restoreFullBackup(c,b,{slots:[1,4],mainCurrent:true,imuCurrent:true});assert.equal(c.data.records[1],b.records[0]);assert.equal(c.data.records[4],b.records[3]);});
test('unknown capability does not send snapshot commands',async()=>{const c=fake();c.last={...fw,backup_supported:false};await assert.rejects(captureFullBackup(c));assert.equal(c.commands.length,0);});
