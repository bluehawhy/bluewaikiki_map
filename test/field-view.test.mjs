import assert from 'node:assert/strict';
import test from 'node:test';
import {STREET} from '../web/field-roads.js';
import {attachFieldView, FIELD, FIELD_BUILDINGS, stepToward} from '../web/field-view.js';

class FakeMap {
  handlers = new Map();
  layers = new Map([['buildings','visible'],['road-labels','visible'],
    ['bluewaikiki-3d-buildings','none'],['major-place-labels','visible'],['major-roads','visible']]);
  paint = new Map([['major-roads:line-color','#ffdc5e']]);
  easeCalls = [];
  styles = [];
  pitch = 0; bearing = 0; zoom = 14;
  mouseRotate=false; touchRotate=false;
  dragRotate={isEnabled:()=>this.mouseRotate,enable:()=>{this.mouseRotate=true;},disable:()=>{this.mouseRotate=false;}};
  touchZoomRotate={isEnabled:()=>true,enableRotation:()=>{this.touchRotate=true;},disableRotation:()=>{this.touchRotate=false;}};
  light = {anchor:'map', intensity:.2};
  sky = null;
  center = {lng:126.53, lat:33.50};
  on(name, fn) {const h=this.handlers.get(name) ?? [];h.push(fn);this.handlers.set(name,h);}
  off(name, fn) {this.handlers.set(name,(this.handlers.get(name) ?? []).filter(f=>f!==fn));}
  fire(name) {for (const h of [...this.handlers.get(name) ?? []]) h();}
  getZoom() {return this.zoom;}
  getPitch() {return this.pitch;}
  getBearing() {return this.bearing;}
  getCenter() {return this.center;}
  getSource() {return {};}
  getStyle() {return {layers:[]};}
  getLayer(id) {return this.layers.has(id)?{id}:null;}
  getLayoutProperty(id) {return this.layers.get(id);}
  setLayoutProperty(id, _, value) {this.layers.set(id,value);}
  getPaintProperty(id, key) {return this.paint.get(id+':'+key);}
  setPaintProperty(id, key, value) {this.paint.set(id+':'+key,value);}
  addLayer(layer) {this.styles.push(layer);this.layers.set(layer.id,layer.layout.visibility);}
  getSky() {return this.sky;}
  setSky(x) {this.sky=x;}
  getLight() {return this.light;}
  setLight(x) {this.light=x;}
  easeTo(view) {this.easeCalls.push(view);if ('zoom' in view) this.zoom=view.zoom;
    if ('pitch' in view) this.pitch=view.pitch;if ('bearing' in view) this.bearing=view.bearing;}
}

test('auto-enter at close zoom; hysteresis and complete style restoration', () => {
  // 목적/방법: 확대 단계 경계와 이탈을 모의해 평면 레이어, 하늘, 광원이 모두 복구되는지 검사.
  const map = new FakeMap(), history=[];
  const field = attachFieldView(map,{onChange:x=>history.push(x)});
  assert.equal(field.enter(),false);
  map.fire('load');map.zoom=17.4;map.fire('zoomend');
  assert.equal(field.isActive(),false);
  map.zoom=17.5;map.fire('zoomend');
  assert.deepEqual(history,[true]);assert.equal(map.pitch,FIELD.pitch);
  assert.equal(map.layers.get('buildings'),'none');
  assert.equal(map.layers.get('major-roads'),'none');
  assert.equal(map.layers.get(STREET.asphalt),'visible');
  assert.equal(map.zoom,FIELD.streetZoom);
  assert.equal(map.layers.get(FIELD_BUILDINGS),'visible');
  assert.equal(map.styles[0]['source-layer'],'building');
  map.zoom=17.0;map.fire('zoomend');assert.equal(field.isActive(),true);
  map.zoom=16.7;map.fire('zoomend');
  assert.deepEqual(history,[true,false]);assert.equal(map.pitch,0);
  assert.equal(map.layers.get('buildings'),'visible');
  assert.equal(map.getPaintProperty('major-roads','line-color'),'#ffdc5e');
  assert.equal(map.layers.get('major-roads'),'visible');
  assert.equal(map.layers.get(STREET.asphalt),'none');
  assert.equal(map.layers.get('bluewaikiki-3d-buildings'),'none');
  assert.equal(map.layers.get(FIELD_BUILDINGS),'none');
  assert.equal(map.sky,undefined);assert.equal(map.light.anchor,'map');
});
test('manual exit stays out until zoom is lowered, and keeps bird’s-eye camera', () => {
  // 목적/방법: 높은 확대에서 수동 종료 직후 줌 이벤트가 발생해도 재진입하지 않는지 검사.
  const map=new FakeMap();map.pitch=58;map.bearing=-16;
  const view=attachFieldView(map);
  map.fire('load');view.enter();view.exit();
  assert.equal(map.pitch,58);assert.equal(map.bearing,-16);assert.equal(map.zoom,14);
  map.zoom=19;map.fire('zoomend');assert.equal(view.isActive(),false);
  map.zoom=16.6;map.fire('zoomend');map.zoom=18;map.fire('zoomend');
  assert.equal(view.isActive(),true);
  view.destroy();assert.equal(map.handlers.get('zoomend').length,0);
});
test('walking and rotation follow current bearing, without changing zoom', () => {
  // 목적/방법: 제주 기준 북·동 이동 및 키보드 사용자의 회전 동작이 정확한지 확인.
  const map=new FakeMap(),view=attachFieldView(map);map.fire('load');
  assert.ok(stepToward(map.center,0)[1]>map.center.lat);
  assert.ok(stepToward(map.center,90)[0]>map.center.lng);
  assert.ok(stepToward(map.center,90,-35)[0]<map.center.lng);
  view.walk(35);assert.equal(map.easeCalls.length,0);
  view.enter();
  assert.ok(map.mouseRotate && map.touchRotate);
  view.turn(18);assert.equal(map.bearing,0);
  const z=map.zoom;view.walk(35);
  assert.equal(map.zoom,z);assert.ok(map.easeCalls.at(-1).center[1]>map.center.lat);
  view.turn(18);view.resetBearing();assert.equal(map.bearing,0);
  view.exit();assert.ok(!map.mouseRotate && !map.touchRotate);
});
