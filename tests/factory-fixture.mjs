// Synthetic firmware/table and standard blank OTA selector, never actual hardware firmware.
import {createHash} from 'node:crypto';
export const digest=(b,kind='sha256')=>createHash(kind).update(b).digest('hex');
export function section(name,offset,b){return {name,offset,size:b.length,sha256:digest(b),md5:digest(b,'md5'),data:Buffer.from(b).toString('base64')};}
function image(payload,version){
 const end=32+payload,b=Buffer.alloc((end|15)+33);b[0]=233;b[1]=1;b[2]=2;b[3]=0x2f;b[12]=5;b[23]=1;b.writeUInt32LE(0x3c000020,24);b.writeUInt32LE(payload,28);b.writeUInt32LE(0xabcd5432,32);
 if(version)b.write(version,64);let checksum=239;for(const v of b.subarray(32,end))checksum^=v;b[end|15]=checksum;
 Buffer.from(digest(b.subarray(0,(end|15)+1)),'hex').copy(b,(end|15)+1);return b;
}
export function fixture(){
 const version='2026-01-01-full-config-17-ble5-dglab3',boot=image(4048),app=image(224,version),table=Buffer.alloc(3072,255),selector=Buffer.alloc(8192,255);
 const rows=[[1,2,0x9000,0x5000,'nvs'],[1,0,0xe000,0x2000,'otadata'],[0,16,0x10000,0x140000,'app0'],[0,17,0x150000,0x140000,'app1'],[1,130,0x290000,0x160000,'spiffs'],[1,3,0x3f0000,0x10000,'coredump']];
 rows.forEach(([type,subtype,offset,size,label],i)=>{const p=i*32;table.fill(0,p,p+32);table.writeUInt16LE(0x50aa,p);table[p+2]=type;table[p+3]=subtype;table.writeUInt32LE(offset,p+4);table.writeUInt32LE(size,p+8);table.write(label,p+12);});
 table.writeUInt16LE(0xebeb,192);Buffer.from(digest(table.subarray(0,192),'md5'),'hex').copy(table,208);
 selector.writeUInt32LE(1,0);Buffer.from('9a984347','hex').copy(selector,28);selector.writeUInt32LE(0,4096);
 return {format:'dogolab-c3-factory',schema:1,chip:'ESP32-C3',flash_bytes:0x400000,mode:'production',target:'esp32c3_full_device_configurable',version,
  bootloader_size:boot.length,bootloader_md5:digest(boot,'md5'),partition_md5:digest(table,'md5'),partition_sha256:digest(table),
  parts:[section('bootloader',0,boot),section('partitions',0x8000,table),section('application',0x10000,app),section('ota-selector',0xe000,selector)]};
}
export function fakeLoader(){
 const calls=[],hashes=new Map(),security={flags:0,flashCryptCnt:0,chipId:5};
 return {calls,hashes,security,IS_STUB:true,secureDownloadMode:false,flash:'4MB',mac:'AA:BB:CC:DD:EE:FF',
  chip:{CHIP_NAME:'ESP32-C3',readMac:async l=>l.mac},
  getSecurityInfo:async function(){calls.push(['security']);return this.security;},detectFlashSize:async function(){return this.flash;},
  eraseFlash:async function(){calls.push(['erase']);hashes.set('0:4194304',digest(Buffer.alloc(0x400000,255),'md5'));hashes.set('36864:20480',digest(Buffer.alloc(0x5000,255),'md5'));},
  flashMd5sum:async(a,n)=>{calls.push(['hash',a,n]);return hashes.get(`${a}:${n}`)||'0'.repeat(32);},
  writeFlash:async function(o){const p=o.fileArray[0];calls.push(['write',p.address,o.eraseAll]);hashes.set(`${p.address}:${p.data.length}`,digest(p.data,'md5'));o.reportProgress(0,p.data.length,p.data.length);},
  after:async mode=>calls.push(['reboot',mode])};
}
