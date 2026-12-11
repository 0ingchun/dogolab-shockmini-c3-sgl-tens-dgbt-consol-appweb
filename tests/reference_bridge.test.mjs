import test from 'node:test';
import assert from 'node:assert/strict';
import {RELEASE,BRIDGE_PRESETS,bridgeProfile,bridgeCommand,bridgeTimeline,supportsReferenceBridge,profile,components,referencePairs} from '../model.mjs';
import {applyAll} from '../save.mjs';

const current={firmware:RELEASE.bench,protocol:RELEASE.serialProtocol,bridge:{reference_profile:1}};
test('half-us preview matches config22 while old firmware retains integer widths',()=>{
  for(let level=1;level<=100;level++){
    assert.equal(bridgeTimeline(BRIDGE_PRESETS.measured,level,100).width,level*1.5);
    assert.equal(bridgeTimeline(BRIDGE_PRESETS.measured,level,100,false).width,Math.floor(level*1.5+.5));
    assert.equal(bridgeTimeline(bridgeProfile(150,500,1,7.5),level,100).width,Math.floor(level*1.5+.5));
  }
  assert.ok(supportsReferenceBridge({...current,firmware:'2026-12-11-bench-config-21-ble5-dglab3'}));
});
test('reference capability requires both known version and explicit feature readback',()=>{
  assert.ok(supportsReferenceBridge(current));
  for(const bad of [null,{...current,bridge:{}},{...current,firmware:'unknown'},{...current,protocol:12},
    {...current,bridge:{reference_profile:true}},{...current,bridge:{reference_profile:2}}])assert.equal(supportsReferenceBridge(bad),false);
});
test('reference command is explicit and timing fields cannot silently customize this mode',()=>{
  assert.equal(bridgeCommand(BRIDGE_PRESETS.measured),'BRIDGESET 150 500 1 7.5 2');
  for(const a of [[100,500,1,7.5,2],[150,501,1,7.5,2],[150,500,2,7.5,2],[150,500,1,15,2]])assert.throws(()=>bridgeProfile(...a));
  assert.equal(bridgeProfile(150,500,1,7.5).mode,0);
});
test('unsupported reference writes reject before STOP or any transmission',async()=>{
  for(const last of [{...current,bridge:{}},{...current,firmware:'2026-12-10-full-config-18-ble5-dglab3'}]){
    const sent=[],client={last,async request(c){sent.push(c);}};
    await assert.rejects(applyAll(client,profile(50000,.5,65),BRIDGE_PRESETS.measured,components()),/没有原机实测/);
    assert.deepEqual(sent,[]);
  }
});
test('reference zero level has no pulse events',()=>{
  assert.deepEqual(bridgeTimeline(BRIDGE_PRESETS.measured,0,1000).events,[]);
});
test('all 231 encoded periods use the measured boundaries, 1ms pairs and 500us phases',()=>{
  for(let code=10;code<=240;code++){
    const period=code<=100?code:code<=200?100+(code-100)*5:600+(code-200)*10;
    const n=code<=50?1:code<=101?2:code<=125?3:code<=172?4:code<=221?5:6;
    assert.equal(referencePairs(period),n);
    const v=bridgeTimeline(BRIDGE_PRESETS.measured,100,period);
    assert.equal(v.pairs,n);assert.equal(v.events.length,n*4);
    assert.equal(v.events[1].start-v.events[0].start,500);
    if(n>1)assert.equal(v.events[2].start-v.events[0].start,1000);
  }
  assert.equal(referencePairs(9),0);assert.equal(referencePairs(1001),0);
});
