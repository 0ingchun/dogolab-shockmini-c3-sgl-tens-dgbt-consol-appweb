import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '../serial.mjs';
import {shutdownDevice,restartDevice} from '../save.mjs';
import {backupReply} from './backup-fixture.mjs';

for(const [name,action,command,message] of [
 ['shutdown',shutdownDevice,'DEVICESHUTDOWN','device_shutdown_scheduled'],
 ['restart',restartDevice,'DEVICERESTART','device_restart_scheduled']
])test(`${name}: real Client accepts the device receipt, then closes without timeout`,async()=>{
 const sent=[];let receive,closed=false;
 const transport={async open(rx){receive=rx;},async close(){closed=true;},async write(bytes){
  for(const line of new TextDecoder().decode(bytes).trim().split('\n')){
   sent.push(line);
   const reply=backupReply({hold:line!=='BOOST?',message:line==='BOOST?'?'status':line==='BOOSTSTOP'?'held_output_off':message});
   receive(new TextEncoder().encode('BOOST '+JSON.stringify(reply)+'\n'));
  }
 }};
 const client=new Client({timeout:100});
 await client.connect(transport);await action(client);
 assert.deepEqual(sent,['BOOST?','BOOSTSTOP',command]);
 assert.equal(closed,true);assert.equal(client.connected,false);
});
