import {MAX_DUTY_PERCENT} from './model.mjs';

export const SLIDER_FIELDS={
  ledBrightness:{min:0,max:255,step:1,unit:' / 255',label:'指示灯亮度'},
  frequency:{min:1,max:1000,step:0.001,wheelStep:1,unit:'kHz',label:'Boost频率'},
  first:{min:0,max:MAX_DUTY_PERCENT,step:'any',wheelStep:0.1,unit:'%',label:'起始占空比'},
  last:{min:0,max:MAX_DUTY_PERCENT,step:'any',wheelStep:0.1,unit:'%',label:'终止占空比'},
  width100:{min:1,max:200,step:1,unit:'µs',label:'等级100每相脉宽'},
  phaseStart:{min:2,max:9997,step:1,unit:'µs',label:'两相起点间隔'},
  pairInterval:{min:1,max:10,step:1,unit:'ms',label:'脉冲对起点间隔'},
  burstCoefficient:{min:0.001,max:31,step:'any',wheelStep:0.1,unit:'×',label:'每周期脉冲对数量系数'}
};
export function sliderBounds(id,values){
  const spec=SLIDER_FIELDS[id];if(!spec)throw Error('Unknown slider');
  let min=spec.min,max=spec.max;
  const valid=key=>Number.isFinite(values[key])&&values[key]>=SLIDER_FIELDS[key].min&&values[key]<=SLIDER_FIELDS[key].max;
  const integer=key=>valid(key)&&Number.isInteger(values[key]);
  if(id==='first'){if(!valid('last'))return null;max=Math.min(max,values.last);}
  if(id==='last'){if(!valid('first'))return null;min=values.first;}
  if(id==='width100'){
    if(!integer('phaseStart')||!integer('pairInterval'))return null;
    max=Math.min(max,values.phaseStart-1,values.pairInterval*1000-values.phaseStart-2);
  }
  if(id==='phaseStart'){
    if(!integer('width100')||!integer('pairInterval'))return null;
    min=values.width100+1;max=values.pairInterval*1000-values.width100-2;
  }
  if(id==='pairInterval'){
    if(!integer('width100')||!integer('phaseStart'))return null;
    min=Math.max(1,Math.ceil((values.phaseStart+values.width100+2)/1000));
  }
  return max>=min?{...spec,min,max}:null;
}

export function wheelValue(value,bounds,deltaY,fine=false){
  if(!bounds||!Number.isFinite(value)||!Number.isFinite(deltaY)||deltaY===0||value<bounds.min||value>bounds.max)return null;
  const grid=Number(bounds.step),index=(value-bounds.min)/grid;
  if(Number.isFinite(grid)&&grid>0&&Math.abs(index-Math.round(index))>1e-7)return null;
  let step=bounds.wheelStep??Number(bounds.step);
  if(fine&&bounds.step!==1)step/=10;
  if(!Number.isFinite(step)||step<=0)return null;
  return Math.max(bounds.min,Math.min(bounds.max,Number((value-Math.sign(deltaY)*step).toFixed(12))));
}
export function bindWheel(range,read=()=>({value:Number(range.value),bounds:{min:Number(range.min),max:Number(range.max),step:Number(range.step)||1}}),blocked=()=>false){
  range.title='滚轮向上增加、向下减少；Shift细调（整数参数仍按1步进）';
  range.addEventListener('wheel',event=>{
    if(range.disabled||blocked()||event.ctrlKey||event.metaKey||event.altKey)return;
    const {value,bounds}=read(),next=wheelValue(value,bounds,event.deltaY,event.shiftKey);
    if(next===null)return;event.preventDefault();
    if(next===value)return;
    range.value=String(next);
    range.dispatchEvent(new Event('input',{bubbles:true}));
  },{passive:false});
}

export function mountSliders({onStart=()=>{},onEnd=()=>{},onCancel=()=>{}}={}){
  const pairs=[],api={dragging:false,sync};
  for(const [id,spec] of Object.entries(SLIDER_FIELDS)){
    const input=document.getElementById(id),box=document.createElement('div');box.className='parameter-slider';
    const range=document.createElement('input');range.type='range';range.id=id+'Range';
    range.setAttribute('aria-label',spec.label+'滑条');range.setAttribute('aria-describedby',id+'RangeHint');
    const hint=document.createElement('p');hint.id=id+'RangeHint';hint.className='range-hint';
    input.setAttribute('aria-describedby',hint.id);
    box.append(range,hint);input.closest('.unit-input').after(box);pairs.push({id,input,range,hint,spec});
    range.addEventListener('input',()=>{input.value=range.value;input.dispatchEvent(new Event('input',{bubbles:true}));});
    bindWheel(range,()=>({value:input.value.trim()?Number(input.value):NaN,bounds:sliderBounds(id,Object.fromEntries(pairs.map(p=>[p.id,p.input.value.trim()?Number(p.input.value):NaN])))}),()=>api.dragging);
    range.addEventListener('pointerdown',event=>{
      if(range.disabled)return;api.dragging=true;onStart();
      try{range.setPointerCapture(event.pointerId);}catch{}
    });
    range.addEventListener('pointerup',()=>{if(api.dragging){api.dragging=false;onEnd();}});
    const cancel=()=>{if(api.dragging){api.dragging=false;onCancel();}};
    range.addEventListener('pointercancel',cancel);range.addEventListener('lostpointercapture',cancel);
  }
  window.addEventListener('blur',()=>{if(api.dragging){api.dragging=false;onCancel();}});
  function sync(){
    const values=Object.fromEntries(pairs.map(({id,input})=>[id,input.value.trim()?Number(input.value):NaN]));
    for(const {id,input,range,hint,spec} of pairs){
      const bounds=sliderBounds(id,values);
      const b=bounds||spec;
      if(id==='ledBrightness'&&input.dataset.legacy==='true'){b.max=100;b.unit='%（旧版）';}
      range.min=String(b.min);range.max=String(b.max);range.step=String(b.step);
      // Range controls may clamp their own thumb, but never silently modify the
      // text input or another parameter. Invalid drafts remain visible.
      input.min=String(b.min);input.max=String(b.max);
      if(id==='first'||id==='last')input.step='any';
      range.disabled=input.disabled||!bounds||b.min===b.max;
      if(Number.isFinite(values[id]))range.value=String(Math.max(b.min,Math.min(b.max,values[id])));
      const fmt=v=>v===MAX_DUTY_PERCENT?'99.999992…':String(v);
      hint.textContent=input.disabled&&['width100','phaseStart','pairInterval','burstCoefficient'].includes(id)?'当前模式固定参数，或正在通信。':
        !bounds?'关联参数尚无有效范围，请先修正其他输入。':`当前可调 ${fmt(b.min)}–${fmt(b.max)} ${spec.unit}`;
      if(bounds&&Number.isFinite(values[id])&&(values[id]<b.min||values[id]>b.max))hint.textContent+=' · 输入值超出范围，未应用';
      range.setAttribute('aria-valuetext',`${range.value} ${spec.unit}`);
    }
  }
  return api;
}
