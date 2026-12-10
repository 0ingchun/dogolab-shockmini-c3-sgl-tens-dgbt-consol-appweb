import {RELEASE,profile,bridgeProfile,components,WEB_VERSION,CONFIG_FIRMWARE,CONFIG_LED_FIRMWARE,systemProfile,radioProfile} from './model.mjs';
import {sameConfig} from './save.mjs';

// Scale to protocol units: microhenry and microfarad. Unit changes are display-only.
export const COMPONENT_UNITS={inductor:{uH:1,mH:1000},outputCap:{uF:1,nF:0.001},inputCap:{uF:1,nF:0.001}};
export const DEFAULT_UNITS={inductor:'uH',outputCap:'uF',inputCap:'uF'};
export function unitScale(id,unit){
  const scale=COMPONENT_UNITS[id]?.[unit];if(!scale)throw Error('不支持的元件单位');return scale;
}
function clean(value){return Number(value.toPrecision(15));}
export function toBase(id,value,unit){
  if(String(value).trim()===''||!Number.isFinite(Number(value)))throw Error('元件数值不能为空或无效；未知请填写0');
  const base=clean(Number(value)*unitScale(id,unit));
  if(!Number.isFinite(base)||base<0||base>1000000)throw Error('元件记录换算后须为0–1000000 µH/µF；0表示未填写');
  return base;
}
export function fromBase(id,value,unit){return clean(value/unitScale(id,unit));}
export function convertUnit(id,value,from,to){return clean(Number(value)*unitScale(id,from)/unitScale(id,to));}
export function configExport({boost,bridge,board,system=systemProfile(),radio=radioProfile(),paw=true,units=DEFAULT_UNITS,identity=null,readback=null,connected=false,now=new Date()}){
  const p=profile(boost.hz,boost.first,boost.last);
  const b=bridgeProfile(bridge.width100_us,bridge.phase_start_us,bridge.pair_interval_ms,bridge.burst_coefficient,bridge.mode);
  const c=components(board.inductor_uh,board.output_cap_uf,board.input_cap_uf);
  const s=systemProfile(system.battery_empty_adc,system.battery_full_adc,system.boot_timeout_s,system.led_brightness_pct,system.led_brightness,system.battery_warning_pct,system.battery_shutdown_pct);
  const radioSettings=radioProfile(radio.ble_console,radio.tx_power_dbm,radio.alias);
  for(const id of Object.keys(DEFAULT_UNITS))unitScale(id,units[id]);
  if(typeof paw!=='boolean')throw Error('内置爪印开关无效');
  const matches=readback?!!sameConfig(readback,p,b,c,s,radioSettings,paw):null;
  return {
    format:'dogolab-c3-boost-config',schema_version:s.battery_warning_pct!==undefined?7:s.led_brightness!==undefined?6:s.led_brightness_pct===undefined?4:5,exported_at:now.toISOString(),web_version:WEB_VERSION,
    target:s.led_brightness!==undefined?{firmware:RELEASE.production,protocol:RELEASE.serialProtocol}:s.led_brightness_pct===undefined?{firmware:CONFIG_FIRMWARE,protocol:10}:{firmware:CONFIG_LED_FIRMWARE,protocol:11},source:'editor',versions:readback?.versions?{...readback.versions}:null,
    device_identity:identity?{firmware:identity.firmware,protocol:identity.protocol}:null,
    verification:{connected:!!connected,matches_last_readback:matches,
      saved_at_last_readback:readback?.protocol>=5?!!readback.persistent:null,
      editor_saved_at_last_readback:readback?.protocol>=5?matches&&!!readback.persistent:null,
      note:'编辑区快照；最近读回不代表实时状态。导出不读取、不应用、不写NVS，也不包含强度或播放指令。'},
    config:{boost:{hz:p.hz,start_pct:p.first,end_pct:p.last},bridge:b,components:c,system:s,radio:radioSettings,paw:{enabled:paw}},
    display_units:{...units}
  };
}
