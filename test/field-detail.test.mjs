import assert from 'node:assert/strict';
import test from 'node:test';
import {facadeWindows,glassPaint,reflectedNeighbour} from '../web/field-facades.js';
import {STREET,metricStroke,roadProfile,showFieldRoads} from '../web/field-roads.js';
import {streetFurniture,streetShadows,streetCamera} from '../web/field-streetscape.js';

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
test('street widths follow metric cross-sections, not 2D width settings',()=>{
  // 목적/방법: 대로·일방·골목·램프와 실차선 태그를 비교하고 확대당 실제 폭 비율을 확인.
  const wide=roadProfile({class:'primary'});
  const one=roadProfile({class:'primary',oneway:1});
  assert.equal(wide.lanes,6);assert.ok(Math.abs(wide.asphalt-24.4)<1e-9);assert.equal(wide.sidewalk,3.1);
  assert.equal(one.lanes,3);assert.ok(one.asphalt<wide.asphalt);
  assert.equal(roadProfile({class:'primary',lanes:'4'}).lanes,4);
  assert.equal(roadProfile({class:'motorway',ramp:1}).lanes,1);
  assert.ok(roadProfile({class:'residential'}).asphalt<wide.asphalt);
  assert.equal(roadProfile({class:'primary',brunnel:'tunnel'}),null);
  const metric=metricStroke(21.4);
  assert.equal(metric[6][1]/metric[4][1],64);
});
test('curbs and continuous asphalt are ordered below lane paint',()=>{
  // 목적/방법: 실제 MapLibre 레이어 사양을 모의해 보도-차도-차선 순서와 평면 복귀를 검사.
  const all=new Map();
  const before=[];
  const map={getLayer:id=>all.get(id)||id==='road-lane-center-two-way',getStyle:()=>({}),
    getSource:()=>true,addLayer:(layer,id)=>{all.set(layer.id,layer);before.push(id);},
    setLayoutProperty:(id,k,v)=>{all.get(id).layout[k]=v;}};
  assert.equal(showFieldRoads(map,true),true);
  assert.deepEqual([...all.keys()].slice(0,5),Object.values(STREET));
  assert.ok([...all.values()].every(l=>l.layout.visibility==='visible' && l['source-layer']==='transportation'));
  assert.ok(before.every(x=>x==='road-lane-center-two-way'));
  assert.equal(showFieldRoads(map,false),false);
  assert.ok([...all.values()].every(l=>l.layout.visibility==='none'));
});
test('furniture is bounded and avoids streets and tunnel inputs',()=>{
  // 목적/방법: 동일한 도로를 중복 입력해 가로등 예산을 검사하고 터널에는 설치하지 않음.
  const roads=[{geometry:{type:'LineString',coordinates:[[126.519,33.5],[126.522,33.5]]},properties:{class:'primary'}}];
  const graph=streetFurniture(roads,[],center,{limit:2});
  assert.equal(graph.features.length,8);
  assert.ok(graph.features.every(f=>f.geometry.coordinates[0].every(([x,y])=>Math.abs(y-center.lat)*111195>10)));
  assert.equal(streetFurniture([{...roads[0],properties:{class:'primary',brunnel:'tunnel'}}],[],center).features.length,0);
});

test('morning shade is swept west from real footprints and bounded',()=>{
  // 목적/방법: 중복 및 공중 구조물 그림자는 제외하고, 지상 건물 투영 방향을 비교.
  const a=square(box,13,0);
  const result=streetShadows([a,a,square(box,18,7)],center,3);
  assert.equal(result.features.length,1);
  const ring=result.features[0].geometry.coordinates[0];
  assert.ok(Math.min(...ring.map(p=>p[0]))<box[0][0]);
  assert.equal(Math.max(...ring.map(p=>p[0])),box[1][0]);
});

test('road camera aligns to nearby surface roads and keeps the forward heading',()=>{
  // 목적/방법: 가까운 대로에서 동서 방향 유지, 먼 도로와 터널에선 이동하지 않음.
  const road={geometry:{type:'LineString',coordinates:[[126.519,33.5],[126.522,33.5]]},properties:{class:'primary'}};
  const start={lng:126.52,lat:33.5001};
  assert.equal(streetCamera([road],start,88).bearing,90);
  assert.equal(streetCamera([road],start,-100).bearing,-90);
  assert.equal(streetCamera([road],{lng:126,lat:33.5},90),undefined);
  assert.equal(streetCamera([{...road,properties:{class:'primary',brunnel:'tunnel'}}],start,88),undefined);
});

test('reflected buildings darken only the panes their outlines and height can reach',()=>{
  // 목적/방법: 마주 보는 건물의 위치·높이·카메라 방향을 바꿔 유리 반사 차폐 확인.
  const opposite={key:'other',x0:-4,x1:4,y0:-18,y1:-12,low:0,high:15};
  assert.ok(reflectedNeighbour([opposite],'pane',0,0,2,0,-1,0,85)>.5);
  assert.equal(reflectedNeighbour([opposite],'pane',0,0,18,0,-1,0,85),0);
  assert.equal(reflectedNeighbour([opposite],'pane',0,0,2,0,-1,180,85),0);
  assert.equal(reflectedNeighbour([opposite],'other',0,0,2,0,-1,0,85),0);
  assert.equal(reflectedNeighbour([opposite],'pane',8,0,2,0,-1,0,85),0);
});
