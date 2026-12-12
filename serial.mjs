import {readReply,messages} from './model.mjs';
import {readImuReply,IMU_RECEIPTS,IMU_MESSAGES} from './imu-model.mjs';
export class Usb {
  constructor({port=null,onWarning=()=>{}}={}){this.selectedPort=port;this.onWarning=onWarning;}
  async open(receive,lost){
    if(!globalThis.navigator?.serial)throw Error('请使用支持Web Serial的桌面Chrome或Edge，并从localhost或HTTPS打开');
    this.closing=false;this.closeTask=null;this.signalWarning='';this.port=this.selectedPort||await navigator.serial.requestPort();
    try{
      await this.port.open({baudRate:115200});
      try{await this.port.setSignals({dataTerminalReady:true,requestToSend:false});}
      catch(error){
        const info=this.port.getInfo?.();
        if(info?.usbVendorId!==0x303a||info.usbProductId!==0x1001||!this.port.readable||!this.port.writable||!['NetworkError','NotSupportedError'].includes(error.name))throw error;
        this.signalWarning=`USB控制信号未设置：${error.message}；尝试读取固件应答，只有有效应答才确认连接。`;
        this.onWarning(this.signalWarning);
      }
      this.writer=this.port.writable.getWriter();this.reader=this.port.readable.getReader();
      this.task=(async()=>{try{while(true){const {value,done}=await this.reader.read();if(done)break;receive(value);}}
        catch(e){if(!this.closing)lost(e);}finally{this.reader.releaseLock();if(!this.closing)lost(Error('USB连接已断开，App可能仍在输出'));}})();
    }catch(e){await this.close();throw e;}
  }
  async write(bytes){await this.writer.write(bytes);}
  close(){
    if(this.closeTask)return this.closeTask;this.closing=true;
    this.closeTask=this.closePort();return this.closeTask;
  }
  async closePort(){
    try{await this.reader?.cancel();await this.task;}catch{}
    try{this.writer?.releaseLock();}catch{}
    if(!this.signalWarning)try{await this.port?.setSignals({dataTerminalReady:false,requestToSend:false});}catch{}
    try{await this.port?.close();}catch{}
  }
}
export const BLE_UUIDS=Object.freeze({
  service:'c0de0001-1210-4000-8000-000000000003',
  rx:'c0de0002-1210-4000-8000-000000000003',
  tx:'c0de0003-1210-4000-8000-000000000003'
});
export class Ble {
  constructor({device=null,disconnectOnClose=true}={}){this.selectedDevice=device;this.disconnectOnClose=disconnectOnClose;}
  async open(receive,lost){
    if(!globalThis.navigator?.bluetooth)throw Error('请用支持Web Bluetooth的Chrome/Edge，从localhost或HTTPS打开');
    this.closing=false;
    // The dedicated identity advertises this UUID and the saved custom alias.
    this.device=this.selectedDevice||await navigator.bluetooth.requestDevice({filters:[{services:[BLE_UUIDS.service]}],optionalServices:[BLE_UUIDS.service]});
    this.onLost=()=>{if(!this.closing)lost(Error('蓝牙调参连接已断开；请检查App输出状态'));};
    this.device.addEventListener('gattserverdisconnected',this.onLost);
    try{
      const server=await this.device.gatt.connect(),service=await server.getPrimaryService(BLE_UUIDS.service);
      this.rx=await service.getCharacteristic(BLE_UUIDS.rx);this.tx=await service.getCharacteristic(BLE_UUIDS.tx);
      this.onValue=e=>{const v=e.target.value;receive(new Uint8Array(v.buffer,v.byteOffset,v.byteLength));};
      this.tx.addEventListener('characteristicvaluechanged',this.onValue);
      await this.tx.startNotifications();
    }catch(e){await this.close();throw e;}
  }
  async write(bytes){
    for(let i=0;i<bytes.length;i+=20){
      if(this.closing||!this.device?.gatt.connected)throw Error('蓝牙调参连接已关闭');
      await this.rx.writeValueWithResponse(bytes.slice(i,i+20));
    }
  }
  async close(){
    if(this.closing)return;this.closing=true;
    this.tx?.removeEventListener('characteristicvaluechanged',this.onValue);
    this.device?.removeEventListener('gattserverdisconnected',this.onLost);
    if(this.disconnectOnClose)this.device?.gatt.disconnect();
    else if(this.device?.gatt.connected)try{await this.tx?.stopNotifications();}catch{}
  }
}
export class Client {
  constructor({log=()=>{},status=()=>{},identity=()=>{},lost=()=>{},imu=()=>{},timeout=3000}={}){
    this.imu=imu;this.lastImu=null;
    this.log=log;this.status=status;this.identity=identity;this.lost=lost;this.timeout=timeout;this.connected=false;this.pending=null;
  }
  async connect(transport){
    this.transport=transport;this.buffer='';this.discard=false;this.decoder=new TextDecoder();this.last=null;this.syncLine=true;
    try{await transport.open(bytes=>this.receive(bytes),e=>this.fail(e));this.connected=true;return await this.request('BOOST?');}
    catch(e){await this.close();throw e;}
  }
  receive(bytes){
    for(const ch of this.decoder.decode(bytes,{stream:true})){
      if(ch==='\n'){
        if(!this.discard)this.line(this.buffer.replace(/\r$/,''));
        this.buffer='';this.discard=false;
      }else if(this.buffer.length<8192&&!this.discard)this.buffer+=ch;
      else{this.buffer='';this.discard=true;}
    }
  }
  line(line){
    if(line.startsWith('BACKUP ')){
      this.log('RX',line);const p=this.pending;
      if(!this.connected||!p?.command.startsWith('BACK'))return;
      try{
        const r=JSON.parse(line.slice(7));
        if(typeof r.ok!=='boolean'||typeof r.message!=='string')throw Error('备份协议回复无效');
        const expected={'BACKUP?':'snapshot',BACKBEGIN:'begin',BACKPUT:'chunk',BACKCOMMIT:'committed_restart_required',BACKCANCEL:'cancelled'}[p.command.split(' ')[0]];
        if(!r.ok||r.message===expected){p.response=r;this.finish();}
      }catch(e){this.fail(e);}return;
    }
    if(line.startsWith('IMU ')){
      this.log('RX',line);let r;try{r=readImuReply(line);}catch(e){this.fail(e);return;}
      if(!this.connected)return;this.lastImu=r;this.imu(r);
      const p=this.pending,expected=p&&IMU_RECEIPTS[p.command.split(' ')[0]];
      if(expected&&(!r.ok||r.message===expected)){p.response=r;this.finish();}return;
    }
    if(!line.startsWith('BOOST '))return; // Keep high-rate IMU/BLE logs out of the UI.
    this.log('RX',line);
    let r;try{
      const raw=JSON.parse(line.slice(6));
      // Display self-reported identity even if the strict protocol check rejects
      // it. This callback never grants write capability.
      if(typeof raw.firmware==='string'&&Number.isInteger(raw.protocol))this.identity({firmware:raw.firmware.slice(0,160),protocol:raw.protocol});
      r=readReply(line);
    }catch(e){this.fail(e);return;}
    if(!this.connected)return;
    if(['boot_defaults_RAM_only','boot_config_loaded'].includes(r.message)){
      if(this.last)this.fail(Error('设备已重启，之前读回值失效，请重新连接'));
      return;
    }
    this.last=r;this.status(r);
    if(!this.pending)return;
    const p=this.pending;
    const expected={ 'BOOST?':['status'],'BRIDGE?':['status'],BOOSTSTOP:['held_output_off'],BOOSTRUN:['released_waiting_for_new_App_frame','already_released'],BOOSTSET:['configure_result_remains_held'],BRIDGESET:['bridge_configure_result_remains_held'],BOARDSET:['board_notes_staged'],SYSTEMSET:['system_settings_staged'],RADIOSET:['radio_settings_staged_reboot_required'],PAWSET:['paw_settings_staged_reboot_required'],DEFAULTSAVE:['default_save_result_remains_held'],DEFAULTLOAD:['default_loaded_RAM_remains_held'],CONFIGLOAD:['saved_config_loaded_RAM_remains_held','factory_config_loaded_RAM_remains_held'],CONFIGCLEAR:['parameters_cleared_reboot_required_remains_held'],CONFIGSAVE:['saved_waiting_for_new_App_frame'],DEVICERESTART:['device_restart_scheduled']}[p.command.split(' ')[0]];
    const shutdownReceipt=p.command==='DEVICESHUTDOWN'&&r.message==='device_shutdown_scheduled';
    if(!r.ok||shutdownReceipt||expected?.includes(r.message)){p.response=r;this.finish();}
  }
  request(command,priority=false){
    if(!this.connected)return Promise.reject(Error('串口未连接'));
    if(this.stopping&&!priority)return Promise.reject(Error('操作已被暂停请求取消'));
    if(this.pending)return Promise.reject(Error('正在等待上一条命令，请稍候'));
    const result=new Promise((resolve,reject)=>{
      const p={command,resolve,reject,written:false,priority};this.pending=p;
      p.timer=setTimeout(()=>this.fail(Error('设备应答超时；状态未知，已关闭连接。请检查App输出状态')),this.timeout);
      this.log('TX',command);
      Promise.resolve().then(()=>{if(!this.connected||this.pending!==p)throw Error('连接已关闭');const prefix=this.syncLine?'\n':'';this.syncLine=false;return this.transport.write(new TextEncoder().encode(prefix+command+'\n'));}).then(()=>{
        if(this.pending===p){p.written=true;this.finish();}
      }).catch(e=>{if(this.pending===p)this.fail(e);});
    });
    this.pendingDone=result.catch(()=>{});return result;
  }
  async priorityStop(){
    if(this.stopping)throw Error('暂停请求已在处理中');
    this.stopping=true;
    try{await this.pendingDone;return await this.request('BOOSTSTOP',true);}
    finally{this.stopping=false;}
  }
  finish(){
    const p=this.pending;if(!p?.written||!p.response)return;
    this.pending=null;clearTimeout(p.timer);
    if(this.stopping&&!p.priority){p.reject(Error('操作已被暂停请求取消'));return;}
    p.response.ok?p.resolve(p.response):p.reject(Error(IMU_MESSAGES[p.response.message]||messages[p.response.message]||p.response.message));
  }
  fail(e){
    const was=this.connected;this.connected=false;this.last=null;
    if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(e);this.pending=null;}
    this.transport?.close().catch(()=>{});if(was)this.lost(e);
  }
  async close(){this.connected=false;this.last=null;if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(Error('连接已关闭'));this.pending=null;}await this.transport?.close();}
}
