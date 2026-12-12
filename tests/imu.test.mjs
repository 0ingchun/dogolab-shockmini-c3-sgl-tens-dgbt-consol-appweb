import test from 'node:test';import assert from 'node:assert/strict';
import {readImuReply,imuSetCommand} from '../imu-model.mjs';import {Client} from '../serial.mjs';import {backupReply} from './backup-fixture.mjs';
export const imuReply=(extra={})=>({protocol:1,ok:true,message:'status',debug:false,ready:true,sample_valid:true,address:104,error:0,sequence:1,sample_age_ms:1,sample_interval_ms:20,
 accel_g:[0,0,1],gyro_dps:[0,0,0],raw_accel_g:[0,0,1],raw_gyro_dps:[0,0,0],angles_deg:[0,0,0],norm_g:1,paw_acceleration:100,button:false,
 settings:{accel_range_g:8,gyro_range_dps:2000,accel_hz:100,gyro_hz:200,alpha:.98,accel_bias_g:[0,0,0],gyro_bias_dps:[0,0,0]},
 calibration:{active:false,count:0,total:150,face:0,status:'idle'},has_saved:false,persistent:false,output_held:true,...extra});
test('IMU replies validate physical fields and reject invalid settings/data',()=>{
 const parse=r=>readImuReply('IMU '+JSON.stringify(r));assert.equal(parse(imuReply()).norm_g,1);
 for(const patch of [{protocol:2},{ready:1},{accel_g:[0,0,null]},{settings:{}},{calibration:{active:true,count:999}},{paw_acceleration:401}])assert.throws(()=>parse(imuReply(patch)));
 assert.equal(readImuReply('BMI270 log'),null);
 assert.equal(imuSetCommand(imuReply().settings),'IMUSET 8 2000 100 200 0.98');
 assert.throws(()=>imuSetCommand({...imuReply().settings,alpha:NaN}));
});
test('IMU transport resolves matching receipt without replacing BOOST identity/state',async()=>{
 let receive,handler;const t={async open(r){receive=r;},async close(){},async write(b){handler(new TextDecoder().decode(b).trim());}};
 const emit=(prefix,r)=>receive(new TextEncoder().encode(prefix+' '+JSON.stringify(r)+'\n'));
 const client=new Client({timeout:1000});handler=()=>emit('BOOST',backupReply({imu_debug_supported:true}));await client.connect(t);const before=client.last;
 for(const [cmd,msg] of [['IMU?','status'],['IMUON','debug_on_output_held'],['IMUOFF','debug_off_output_held'],['IMUSET 8 2000 100 200 0.98','imu_configured'],['IMUCAL 0','calibration_started'],['IMUSAVE','imu_save_result'],['IMULOAD','imu_loaded'],['IMUZERO','angles_reset'],['IMURESET','offsets_reset_unsaved'],['IMUCANCEL','calibration_cancelled']]){
  handler=()=>{if(msg!=='status'){emit('IMU',imuReply());assert.ok(client.pending);}emit('IMU',imuReply({message:msg}));};
  assert.equal((await client.request(cmd)).message,msg);assert.equal(client.last,before);
 }
 handler=()=>emit('IMU',imuReply({ok:false,message:'sensor_offline'}));await assert.rejects(client.request('IMUON'),/BMI270/);await client.close();
});
