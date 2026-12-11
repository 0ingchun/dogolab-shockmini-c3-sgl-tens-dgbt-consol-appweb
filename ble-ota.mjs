export const OTA_UUIDS=Object.freeze({advertised:'c0de0001-1210-4000-8000-000000000003',
 service:'c0de0010-1210-4000-8000-000000000003',control:'c0de0011-1210-4000-8000-000000000003',
 data:'c0de0012-1210-4000-8000-000000000003',status:'c0de0013-1210-4000-8000-000000000003',
 info:'c0de0015-1210-4000-8000-000000000003'});
export const OTA_ERRORS=['无错误','旧鉴权错误，请使用USB更新固件','旧鉴权错误，请使用USB更新固件','命令或队列错误','请断开App和爪印连接','镜像尺寸/状态错误','数据偏移不一致','Flash读写失败','SHA-256不一致','固件镜像无效或芯片不符','30秒无操作超时','连接已断开','内部错误','需先重启预擦除备用分区','电量必须大于50%；请充电，或明确关闭电量门槛后重新开始'];
export function status(view){
 if(view.byteLength!==20||view.getUint8(0)!==3)throw Error('需要 BLE OTA 3 固件（config-16 或更新）；旧版请先使用USB升级');
 return {protocol:view.getUint8(0),state:view.getUint8(1),error:view.getUint8(2),authenticated:!!view.getUint8(3),received:view.getUint32(4,true),
 total:view.getUint32(8,true),payload:view.getUint16(12,true),running:view.getUint8(14),target:view.getUint8(15),sequence:view.getUint32(16,true)};
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export class BleOta {
 constructor(chars){this.chars=chars;this.cancelled=false;this.ready=false;}
 async read(){const r=status(await this.chars.status.readValue());if(r.error)throw Error(OTA_ERRORS[r.error]||`OTA错误${r.error}`);return r;}
 async wait(predicate,timeout=20000,afterSequence=null){const end=Date.now()+timeout;while(Date.now()<end){const r=status(await this.chars.status.readValue());
  if(afterSequence===null||r.sequence!==afterSequence){if(r.error)throw Error(OTA_ERRORS[r.error]||`OTA错误${r.error}`);if(predicate(r))return r;}
  await sleep(15);}throw Error('OTA应答超时，不自动重发数据');}
 async command(text,expected){const before=status(await this.chars.status.readValue());
  const bytes=new TextEncoder().encode(text+'\n');for(let i=0;i<bytes.length;i+=20)await this.chars.control.writeValueWithResponse(bytes.slice(i,i+20));
  return await this.wait(r=>expected===undefined||r.state===expected,20000,before.sequence);
 }
 async authorize(pkg,options={requireBattery:true,clearParameters:false}){
  this.ready=false;this.cancelled=false;this.pkg=null;const app=pkg.parts[0];
  const info=JSON.parse(new TextDecoder().decode(await this.chars.info.readValue()));
  if(info.ota_protocol!==3)throw Error('此页面仅支持免密OTA 3；旧固件请先使用USB升级');
  if(!Number.isInteger(info.slot_size)||info.slot_size<app.size)throw Error('应用分区不足或无效');
  if(!/^20\d{2}-\d{2}-\d{2}-(full|bench)-config-(\d+)-ble[\d.]+-dglab[\d.]+$/.test(pkg.version)||Number(pkg.version.match(/config-(\d+)/)[1])<16)throw Error('免密OTA 3至少需要config-16，不能降级到旧版固件');
  await this.command('HELLO',1);
  await this.command(`OPTIONS ${Number(options.requireBattery!==false)} ${Number(!!options.clearParameters)}`,1);
  await this.command(`PLAN ${app.size} ${app.sha256}`,3);
  this.pkg=pkg;return info;
 }
 async prepare(){if(!this.pkg)throw Error('请先连接检查');await this.command('PREPARE',8);this.ready=false;}
 async upload(progress=()=>{}){
  if(!this.pkg)throw Error('请先连接并完成升级检查');
  this.ready=false;this.cancelled=false;let r=await this.command('START',4);
  const bytes=this.pkg.parts[0].bytes;
  if(r.payload<16||r.payload>240)throw Error('设备报告的分包大小无效');
  try{
   while(r.received<bytes.length){
    if(this.cancelled){await this.command('CANCEL',0);throw Error('已取消，未切换启动分区');}
    const offset=r.received,n=Math.min(r.payload,bytes.length-offset),packet=new Uint8Array(n+4);
    new DataView(packet.buffer).setUint32(0,offset,true);packet.set(bytes.subarray(offset,offset+n),4);
    await this.chars.data.writeValueWithResponse(packet);
    r=await this.wait(x=>x.received===offset+n);progress(r.received,bytes.length);
   }
   await this.command('END',5);this.ready=true;
  }catch(e){this.ready=false;throw e;}
 }
 cancel(){this.cancelled=true;}
 async reboot(){if(!this.ready)throw Error('镜像尚未通过设备校验');await this.command('REBOOT',7);this.ready=false;}
}
