import {compatibility,profile,bridgeProfile,components,systemProfile,radioProfile} from './model.mjs';
export const RECORD_NAMES=['当前临时调参','开机保存调参','独立默认备份','当前IMU设置与校准','已保存IMU设置与校准'];
export function absent(r){return r&&typeof r==='object'&&Object.keys(r).length===1&&r.absent==='';}
export function decodeRecord(record,slot){
  if(absent(record)&&[1,2,4].includes(slot))return null;
  const imu=slot>=3,size=imu?56:104;
  if(typeof record!=='string'||record.length!==size*2||!/^[a-f0-9]+$/i.test(record))throw Error(`${RECORD_NAMES[slot]}记录长度或编码无效`);
  const bytes=Uint8Array.from(record.match(/../g),x=>parseInt(x,16)),v=new DataView(bytes.buffer);
  const w=Array.from({length:size/4},(_,i)=>v.getUint32(i*4,true)),f=i=>v.getFloat32(i*4,true);
  let hash=2166136261;for(const b of bytes.slice(0,-4))hash=Math.imul((hash^b)>>>0,16777619)>>>0;
  if(hash!==w.at(-1))throw Error(`${RECORD_NAMES[slot]}校验失败`);
  if(imu){
    if(w[0]!==0x494d5531||w[1]!==1||![2,4,8,16].includes(w[2])||![125,250,500,1000,2000].includes(w[3])||![50,100,200].includes(w[4])||![50,100,200].includes(w[5])||!Number.isFinite(f(6))||f(6)<0||f(6)>1)throw Error('IMU设置无效');
    for(let i=7;i<=12;i++)if(!Number.isFinite(f(i))||Math.abs(f(i))>(i<10?.3:10))throw Error('IMU校准偏置超限');
    return {accel_range_g:w[2],gyro_range_dps:w[3],accel_hz:w[4],gyro_hz:w[5],alpha:f(6),accel_bias_g:[f(7),f(8),f(9)],gyro_bias_dps:[f(10),f(11),f(12)]};
  }
  if(w[0]!==0x43423344||w[1]!==7||(w[24]&254)||w[16]>1)throw Error('仅支持已验证的调参记录版本7');
  profile(w[2],f(3),f(4));const bridge=bridgeProfile(w[5],w[6],w[7],f(8),w[9]);
  const board=components(f(10),f(11),f(12));
  const system=systemProfile(w[13],w[14],w[15],undefined,(w[24]>>>8)&255,(w[24]>>>16)&255,w[24]>>>24);
  const names=bytes.slice(72,96),zero=names.indexOf(0);
  const radio=radioProfile(!!w[16],w[17]-24,new TextDecoder('utf-8',{fatal:true}).decode(zero<0?names:names.slice(0,zero)));
  return {boost:{hz:w[2],start_pct:f(3),end_pct:f(4)},bridge,components:board,system,radio,paw:{enabled:!!(w[24]&1)}};
}
export function validateBundle(data){
  if(data?.format!=='dogolab-c3-complete-config'||data.schema_version!==1||data.target!=='dogolab-c3'||!/^[a-f0-9]{12}$/i.test(data.device_id)||!Array.isArray(data.records)||data.records.length!==5)throw Error('不是配套C3完整配置备份；旧编辑区JSON不是完整备份');
  const decoded=data.records.map(decodeRecord);return {data,decoded};
}
export async function captureFullBackup(client){
  if(client.last?.backup_supported!==true||compatibility(client.last).kind!=='full'||client.last?.power?.off)throw Error('完整备份需要正在运行的config-34及配套能力');
  const r=await client.request('BACKUP?');
  if(r.schema!==1||r.message!=='snapshot'||!r.ok)throw Error('未取得完整快照');
  const data={format:'dogolab-c3-complete-config',schema_version:1,target:'dogolab-c3',exported_at:new Date().toISOString(),device_id:r.device_id,device_identity:{firmware:r.firmware,protocol:client.last.protocol},records:r.records,
    record_names:RECORD_NAMES,note:'含当前RAM、开机保存值、独立默认备份、当前/已保存IMU参数与校准。非整片Flash，不含绑定、播放状态或固件。记录带校验但不是数字签名，仅导入可信文件。'};
  validateBundle(data);return data;
}
export async function restoreFullBackup(client,data,{slots=[1,2,4],mainCurrent=false,imuCurrent=false,onProgress=()=>{}}={}){
  // Validate every record, including unchecked items, before STOP or any write.
  validateBundle(data);
  if(!slots.length||new Set(slots).size!==slots.length||slots.some(s=>![1,2,4].includes(s)))throw Error('请选择有效恢复项目');
  const before=await captureFullBackup(client);
  if(before.device_id.toLowerCase()!==data.device_id.toLowerCase())throw Error('备份属于另一块板，禁止直接复制校准和驱动参数');
  const selected=slots.map(slot=>({slot,record:data.records[slot===1&&mainCurrent?0:slot===4&&imuCurrent?3:slot]}));
  const done=[];
  try{
    const stopped=await client.request('BOOSTSTOP');if(!stopped.hold)throw Error('设备未确认暂停');
    for(const {slot,record} of selected){
      const hex=absent(record)?'':record;
      const begun=await client.request(`BACKBEGIN ${slot} ${hex.length/2}`);
      if(begun.slot!==slot||begun.offset!==0)throw Error('开始恢复应答不匹配');
      for(let at=0;at<hex.length;at+=32){
        const chunk=hex.slice(at,at+32),r=await client.request(`BACKPUT ${at/2} ${chunk}`);
        if(r.slot!==slot||r.offset!==(at+chunk.length)/2)throw Error('上传偏移不匹配');
      }
      const receipt=await client.request('BACKCOMMIT');
      if(receipt.slot!==slot)throw Error('保存应答项目不匹配');
      const readback=await captureFullBackup(client);
      if(JSON.stringify(readback.records[slot])!==JSON.stringify(record))throw Error('存储读回与备份不一致');
      done.push(slot);onProgress([...done]);
    }
    return {before,done,restartRequired:true};
  }catch(e){
    if(client.connected)try{await client.request('BACKCANCEL');}catch{}
    throw Error(`${e.message}。已确认恢复：${done.map(s=>RECORD_NAMES[s]).join('、')||'无'}；失败项可能已写入，请重新读取。输出保持暂停，不自动重试/重启。`);
  }
}
