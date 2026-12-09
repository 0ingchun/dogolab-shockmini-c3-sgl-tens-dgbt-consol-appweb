export const OTA_UUIDS=Object.freeze({advertised:'c0de0001-1210-4000-8000-000000000003',
 service:'c0de0010-1210-4000-8000-000000000003',control:'c0de0011-1210-4000-8000-000000000003',
 data:'c0de0012-1210-4000-8000-000000000003',status:'c0de0013-1210-4000-8000-000000000003',
 nonce:'c0de0014-1210-4000-8000-000000000003',info:'c0de0015-1210-4000-8000-000000000003'});
export const OTA_ERRORS=['无错误','升级密钥不可用','鉴权失败，请检查本板密钥','命令或队列错误','请断开App和爪印连接','镜像尺寸/状态错误','数据偏移不一致','Flash读写失败','SHA-256不一致','固件镜像无效或芯片不符','30秒无操作超时','连接已断开','内部错误','需先重启预擦除备用分区','电量必须大于50%；请充电，或明确关闭电量门槛后重新开始'];
const hex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
export function status(view){
 if(view.byteLength!==20||![2,3].includes(view.getUint8(0)))throw Error('需要 BLE OTA 2 固件（config-13 或更新）；旧版请先使用USB升级');
 return {protocol:view.getUint8(0),state:view.getUint8(1),error:view.getUint8(2),authenticated:!!view.getUint8(3),received:view.getUint32(4,true),
 total:view.getUint32(8,true),payload:view.getUint16(12,true),running:view.getUint8(14),target:view.getUint8(15),sequence:view.getUint32(16,true)};
}
export async function authDigest(key,nonce,size,sha){
 if(!/^[0-9a-f]{64}$/i.test(key)||!/^([0-9a-f]{64})$/i.test(sha)||nonce.length!==32)throw Error('密钥/校验值格式错误，需要64位十六进制密钥');
 const input=new Uint8Array(68);input.set(nonce);new DataView(input.buffer).setUint32(32,size,true);input.set(hex(sha),36);
 const k=await crypto.subtle.importKey('raw',hex(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,input)),x=>x.toString(16).padStart(2,'0')).join('');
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
 async authorize(pkg,key,options={requireBattery:true,clearParameters:false}){
  this.ready=false;this.cancelled=false;this.pkg=null;const app=pkg.parts[0];
  const info=JSON.parse(new TextDecoder().decode(await this.chars.info.readValue()));
  if(![2,3].includes(info.ota_protocol)||info.slot_size<app.size)throw Error('需要OTA 2/3固件或更大的应用分区');
  if(info.ota_protocol===2&&!/^[0-9a-f]{64}$/i.test(key||''))throw Error('当前板上仍是旧版OTA 2；首次迁移须填已保存的本板密钥（可全程无线），没有密钥才需USB升级。新固件之后无需密钥');
  if(info.ota_protocol===2&&(options.requireBattery!==false||options.clearParameters))throw Error('旧OTA 2无法执行电量门槛或升级清参数；首次迁移请明确取消这两项，新固件安装后即可使用');
  // Do not downgrade to OTA 1, which erases Flash while the controller is live.
  if(!/^20\d{2}-\d{2}-\d{2}-(full|bench)-config-(\d+)-ble[\d.]+-dglab[\d.]+$/.test(pkg.version)||Number(pkg.version.match(/config-(\d+)/)[1])<13)throw Error('蓝牙升级至少需要config-13，避免降级为存在Flash擦除断链问题的版本');
  if(info.ota_protocol===3&&Number(pkg.version.match(/config-(\d+)/)?.[1])<16)throw Error('免密OTA 3不能降级到需要密钥的旧固件');
  await this.command('HELLO',1);
  if(info.ota_protocol===3){
    await this.command(`OPTIONS ${Number(options.requireBattery!==false)} ${Number(!!options.clearParameters)}`,1);
    await this.command(`PLAN ${app.size} ${app.sha256}`,3);
    this.pkg=pkg;return info;
  }
  const nonceView=await this.chars.nonce.readValue(),nonce=new Uint8Array(nonceView.buffer,nonceView.byteOffset,nonceView.byteLength);
  await this.command(`PLAN ${app.size} ${app.sha256}`,2);
  const signature=await authDigest(key,nonce,app.size,app.sha256);
  await this.command(`AUTH ${signature}`,3);this.pkg=pkg;return info;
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

// Key acquisition is USB-only and intentionally not included in generic logs.
export async function readUsbOtaKey(port){
 let reader,writer,buffer='';const decoder=new TextDecoder();let pending;
 try{
  await port.open({baudRate:115200});await port.setSignals({dataTerminalReady:true,requestToSend:false});
  reader=port.readable.getReader();writer=port.writable.getWriter();
  const readLine=async predicate=>{
   const deadline=Date.now()+5000;
   while(Date.now()<deadline){
    while(buffer.includes('\n')){const at=buffer.indexOf('\n'),line=buffer.slice(0,at).trim();buffer=buffer.slice(at+1);if(predicate(line))return line;}
    if(buffer.length>8192)throw Error('串口回复过长');
    let timer;const result=await Promise.race([pending??=reader.read(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('USB读取密钥超时')),Math.max(1,deadline-Date.now()));})]).finally(()=>clearTimeout(timer));
    pending=null;if(result.done)throw Error('USB已断开');buffer+=decoder.decode(result.value,{stream:true});
   }throw Error('USB读取超时');
  };
  await writer.write(new TextEncoder().encode('BOOSTSTOP\n'));
  await readLine(line=>{if(!line.startsWith('BOOST '))return false;try{const r=JSON.parse(line.slice(6));return r.ok&&r.hold&&r.message==='held_output_off';}catch{return false;}});
  await writer.write(new TextEncoder().encode('OTAKEY?\n'));
  const line=await readLine(x=>x.startsWith('OTAKEY '));
  const key=line.slice(7);if(!/^[0-9a-f]{64}$/.test(key))throw Error('密钥不可用，请先USB刷入config-13');return key;
 }finally{
  try{await reader?.cancel();}catch{}try{reader?.releaseLock();}catch{}
  try{writer?.releaseLock();}catch{}try{await port.close();}catch{}
 }
}
