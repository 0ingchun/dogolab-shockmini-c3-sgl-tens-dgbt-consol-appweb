export const IMU_RECEIPTS={ 'IMU?':'status',IMUON:'debug_on_output_held',IMUOFF:'debug_off_output_held',IMUSET:'imu_configured',IMUCAL:'calibration_started',IMUCANCEL:'calibration_cancelled',IMUSAVE:'imu_save_result',IMULOAD:'imu_loaded',IMUZERO:'angles_reset',IMURESET:'offsets_reset_unsaved'};
export const IMU_MESSAGES={sensor_offline:'BMI270未就绪，请检查板载传感器及I²C接线。',send_BOOSTSTOP_first:'需要先暂停输出。',enable_debug_first:'请先启用IMU调试。',device_busy:'设备正在升级或重启，不能修改IMU。',pause_paw_first:'请先停止爪印玩法。',calibration_busy:'校准正在进行，可等待或取消。',invalid_imu_command:'IMU参数或命令无效。',sample_stale:'当前没有新鲜采样，请稍后重试。',imu_load_failed:'IMU保存记录读取失败，未恢复。',imu_apply_failed_output_held:'IMU配置或读回失败，输出保持暂停。',imu_save_result:'IMU保存或读回校验失败。'};
export const CALIBRATION_LABELS={idle:'尚未校准',sampling:'正在采集，请保持静止',moving:'抖动过大，已拒绝；原零偏未改',wrong_orientation:'摆放方向不匹配，已拒绝；原零偏未改',offset_out_of_range:'零偏超范围，未应用',complete_unsaved:'校准完成，已应用RAM；请保存IMU设置',cancelled:'已取消',debug_timeout:'调试超时，已取消',sensor_timeout:'传感器采样超时',sensor_offline:'传感器离线',invalid_sample:'无效采样，已取消',owner_changed:'调参控制权改变，调试已关闭',offsets_reset_unsaved:'RAM零偏已清零，尚未保存'};
const vec=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
export function imuSettings(s){
 if(!s||![2,4,8,16].includes(s.accel_range_g)||![125,250,500,1000,2000].includes(s.gyro_range_dps)||![50,100,200].includes(s.accel_hz)||![50,100,200].includes(s.gyro_hz)||!Number.isFinite(s.alpha)||s.alpha<0||s.alpha>1)throw Error('IMU量程、ODR或融合系数无效');
 return s;
}
export function imuSetCommand(s){imuSettings(s);return `IMUSET ${s.accel_range_g} ${s.gyro_range_dps} ${s.accel_hz} ${s.gyro_hz} ${s.alpha}`;}
export function readImuReply(line){
 if(!line.startsWith('IMU '))return null;const r=JSON.parse(line.slice(4));
 if(r.protocol!==1||typeof r.message!=='string'||!['ok','debug','ready','sample_valid','has_saved','persistent','output_held','button'].every(k=>typeof r[k]==='boolean'))throw Error('IMU应答格式无效');
 for(const k of ['accel_g','gyro_dps','raw_accel_g','raw_gyro_dps','angles_deg'])if(!vec(r[k]))throw Error('IMU数据无效');
 if(!['address','sequence','sample_age_ms','sample_interval_ms'].every(k=>Number.isInteger(r[k])&&r[k]>=0)||!Number.isInteger(r.error)||!Number.isFinite(r.norm_g)||!Number.isInteger(r.paw_acceleration)||r.paw_acceleration<0||r.paw_acceleration>400)throw Error('IMU状态无效');
 imuSettings(r.settings);
 if(!vec(r.settings.accel_bias_g)||!vec(r.settings.gyro_bias_dps))throw Error('IMU零偏无效');
 const c=r.calibration;if(!c||typeof c.active!=='boolean'||!Number.isInteger(c.count)||c.count<0||c.count>150||c.total!==150||!Number.isInteger(c.face)||c.face<0||c.face>6||typeof c.status!=='string')throw Error('IMU校准状态无效');return r;
}
