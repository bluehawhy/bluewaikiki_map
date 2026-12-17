import assert from 'node:assert/strict';
import test from 'node:test';
import {facadeWindows,glassPaint} from '../web/field-facades.js';
import {FIELD_EDGES,shoulderGap,showFieldRoadEdges} from '../web/field-roads.js';

const box=[[126.52,33.50],[126.5202,33.50],[126.5202,33.5002],[126.52,33.5002],[126.52,33.50]];
const center={lng:126.52,lat:33.50};
const square=(coords=box,h=13,b=2)=>({geometry:{type:'Polygon',coordinates:[coords]},
  properties:{render_height:h,render_min_height:b}});

test('facade panes sit outside real footprints without extending above their roof',()=>{
  // 목적/방법: 건물 바깥쪽, 반대 와인딩, 층 높이 범위를 검사.
  const {features}=facadeWindows([square()],center);
  assert.ok(features.length>20);
  assert.ok(features.every(x=>x.properties.floor>2 && x.properties.top<13 &&
    x.geometry.coordinates[0].every(([x,y])=>x<box[0][0]||x>box[1][0]||y<box[0][1]||y>box[2][1])));
  const normals=x=>new Set(x.features.map(y=>y.properties.aspect));
  assert.deepEqual(normals(facadeWindows([square(box.slice().reverse())],center)),normals({features}));
});
test('windows deduplicate tile copies, skip far/low buildings and enforce device budget',()=>{
  // 목적/방법: 중복 피처 및 작은 건물을 넣고 실제 생성 수와 상한 확인.
  const result=facadeWindows([square()],center);
  assert.deepEqual(facadeWindows([square(),square(),square(box,3,0)],center),result);
  assert.deepEqual(facadeWindows([square()],{lng:125,lat:33}).features,[]);
  assert.equal(facadeWindows([square()],center,{limit:12}).features.length,12);
  assert.notDeepEqual(glassPaint(0,true),glassPaint(90,true));
  assert.equal(glassPaint(0,false).at(2),'#345064');
});
test('shoulder paint preserves road width expression and sits below lane marks',()=>{
  // 목적/방법: 확대 단계, 아스팔트 원본 필터, 레이어 순서 및 종료 복구 검증.
  const width=['interpolate',['linear'],['zoom'],17,['*',4,2],19,20];
  assert.deepEqual(shoulderGap(width),['interpolate',['linear'],['zoom'],17,['*',['*',4,2],.79],19,['*',20,.79]]);
  let layer,before,visibility;
  const road={id:'major-roads',source:'osm','source-layer':'transportation',filter:['in','class','primary']};
  const map={getLayer:id=>id===FIELD_EDGES?layer:id==='road-lane-center-two-way',
    getStyle:()=>({layers:[road]}),getSource:()=>true,getPaintProperty:()=>width,
    addLayer:(arg,id)=>{layer=arg;before=id;},setLayoutProperty:(id,k,v)=>visibility=v};
  showFieldRoadEdges(map,true);
  assert.equal(before,'road-lane-center-two-way');
  assert.deepEqual(layer.filter,road.filter);
  assert.equal(visibility,'visible');
  showFieldRoadEdges(map,false);
  assert.equal(visibility,'none');
});
