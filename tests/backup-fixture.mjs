import {RELEASE,profile,sample,resolution,bridgeProfile,components,radioProfile,systemProfile} from '../model.mjs';
export function backupReply(extra={}){
  const p=profile(50000,.5,65),a=sample(p,1),b=sample(p,200),radio=radioProfile(true,6,'Demo board');
  return {protocol:13,firmware:RELEASE.production,build_mode:'production',ok:true,message:'status',
    hz:p.hz,timer_hz:p.hz,bits:resolution(p.hz),start_pct:p.first,end_pct:p.last,
    a1_ticks:a.ticks,a200_ticks:b.ticks,a1_actual_pct:a.actual,a200_actual_pct:b.actual,
    hold:false,fault:0,wait_fresh_frame:false,bridge:{...bridgeProfile(150,500,1,7.5,2),reference_profile:1},
    storage_supported:true,persistent:false,has_saved:true,boot_source:'saved',components:components(330,4.7,100),
    system:systemProfile(2290,2880,0,undefined,24,15,1),radio,radio_active:radio,tx_power_readback_dbm:6,usb_name_configurable:false,
    paw:{enabled:false,active:false},defaults:{available:true,matches:false},
    debug_ble:{ready:true,advertising:false,connected:true,address:'AA:BB:CC:DD:EE:FF'},
    versions:{ble_config:'5.0',ble_stack:'test',dglab_protocol:'3.0',paw_protocol:'1.1'},
    battery:{adc_raw:2800,adc_pin_mv:1000,percent:90,sample_age_ms:10},
    pwm_output:{register_ticks:0,register_pct:0,effective_strength:0,active:false},...extra};
}
