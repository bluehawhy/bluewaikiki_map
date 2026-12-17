import test from 'node:test';
import assert from 'node:assert/strict';
import {attachSurfaceLight, reflectionImage, reflectedLight} from '../web/field-light.js';

test('warm sun responds to camera bearing and increases at grazing pitch', () => {
  // 목적/방법: 고정된 화면 필터 대신 카메라와 해의 방향에 따른 강도를 수치로 확인.
  const front = reflectedLight({bearing:105,pitch:77});
  const back = reflectedLight({bearing:285,pitch:77});
  assert.ok(front.warm > back.warm);
  assert.ok(front.scale > reflectedLight({bearing:105,pitch:0}).scale);
});
test('road sheen is bounded; moving water repeats seamlessly in time', () => {
  // 목적/방법: 젖은 도로는 불투명한 띠를 만들지 않고, 물결만 시간에 따라 변하는지 픽셀 검사.
  const road = reflectionImage('road');
  for (let x=0; x<road.width; x++) assert.equal(road.data[x*4+3],0);
  assert.ok(road.data.some((n,i)=>i%4===3 && n>35));
  assert.deepEqual(road,reflectionImage('road',.4));
  const calm = reflectionImage('water',0);
  assert.deepEqual(calm,reflectionImage('water',1));
  assert.notDeepEqual(calm,reflectionImage('water',.33));
  assert.ok(calm.data.every((n,i)=>i%4!==3 || n<=158));
});
test('map layer masks, retuning road width, and animation teardown', () => {
  // 목적/방법: 실제 도로·수면 레이어를 복제하고 차선 뒤에 넣으며, 모드 종료 시 정리되는지 확인.
  const source=new Map([
    ['water',{id:'water',type:'fill',source:'openmaptiles','source-layer':'water'}],
    ['major-roads',{id:'major-roads',type:'line',source:'openmaptiles','source-layer':'transportation',filter:['==','class','primary']}],
    ['road-lane-center-two-way',{id:'road-lane-center-two-way',type:'line'}],
  ]);
  const images=new Map(), order=[], frames=new Map(), cancels=[], state=new Map();
  let number=0, updates=0;
  const map={
    on(){},off(){},getStyle:()=>({layers:[...source.values()]}),
    getSource:()=>true,getLayer:id=>source.get(id),
    getBearing:()=>235,getPitch:()=>77,getPaintProperty:()=>7,
    setLayoutProperty:(id,k,value)=>state.set(id+':'+k,value),
    setPaintProperty:(id,k,value)=>state.set(id+':'+k,value),
    addLayer:(layer,before)=>{source.set(layer.id,layer);order.push([layer.id,before]);},
    removeLayer:id=>source.delete(id),hasImage:id=>images.has(id),addImage:(id,img)=>images.set(id,img),
    updateImage:(id,img)=>{updates++;images.set(id,img);},removeImage:id=>images.delete(id),
  };
  const light=attachSurfaceLight(map,{request:fn=>{frames.set(++number,fn);return number;},cancel:id=>{frames.delete(id);cancels.push(id);}});
  assert.equal(light.setActive(true),true);
  assert.deepEqual(order,[['bw-light-water','major-roads'],['bw-light-major-roads','road-lane-center-two-way']]);
  assert.equal(source.get('bw-light-water')['source-layer'],'water');
  assert.deepEqual(source.get('bw-light-major-roads').filter,source.get('major-roads').filter);
  assert.equal(state.get('bw-light-water:visibility'),'visible');
  assert.equal(frames.size,1);
  const first=[...frames.keys()][0]; const draw=frames.get(first);frames.delete(first);draw(200);
  assert.ok(updates>=3);
  light.syncWidth('major-roads',12);
  assert.equal(state.get('bw-light-major-roads:line-width'),12);
  light.setActive(false);
  assert.ok(cancels.length);assert.equal(frames.size,0);
  assert.equal(state.get('bw-light-water:visibility'),'none');
  light.destroy();
  assert.equal(images.size,0);
});

test('wet patches contain strong but limited reflections that respond to rotation',()=>{
  // 목적/방법: 정면·역광 픽셀을 비교하고 밝은 반사와 무광 아스팔트가 공존하는지 확인.
  const bright=reflectionImage('road',0,reflectedLight({bearing:105,pitch:85}));
  const turned=reflectionImage('road',0,reflectedLight({bearing:285,pitch:85}));
  const alpha=bright.data.filter((_,i)=>i%4===3);
  assert.ok(alpha.some(x=>x>=170));
  assert.ok(alpha.some(x=>x>0 && x<22));
  assert.ok(alpha.every(x=>x<=207));
  assert.notDeepEqual(bright,turned);
});
