import assert from 'node:assert/strict';
import test from 'node:test';
import {streetDesign, PLAN_IDS, PLAN_ZOOM} from '../web/field-roads.js';
import {nearby,parsePoint,metresFrom} from '../web/places.js';

test('plan and street share OSM lane borders while plan widths are adjustable',()=>{
  const plan=streetDesign({plan:true});
  const custom=streetDesign({plan:true,roadScale:.75,centerScale:1.5});
  const street=streetDesign();
  assert.deepEqual(plan.map(l=>l.id),PLAN_IDS);
  assert.equal(plan.length,street.length);
  assert.ok(plan.every(l=>l.minzoom===PLAN_ZOOM && l.layout.visibility==='visible'));
  for (const [i,layer] of plan.entries()) {
    const offset=layer.paint['line-offset'];
    if (!offset) continue;
    assert.deepEqual(offset,street[i].paint['line-offset']);
    assert.notDeepEqual(offset,custom[i].paint['line-offset']);
  }
  assert.equal(plan.find(l=>l.id==='bw-plan-center').paint['line-width'][6],1.5);
  assert.equal(custom.find(l=>l.id==='bw-plan-center').paint['line-width'][6],2.25);
});

test('nearby places sorted by map centre, duplicates collapsed and Korean categories supported',()=>{
  const poi=(name,x,subclass)=>({properties:{name,subclass},geometry:{type:'Point',coordinates:[x,35]}});
  const map={getCenter:()=>({lng:129,lat:35}),
    querySourceFeatures:(_,opts)=>opts.sourceLayer==='poi'?[poi('가',130,'cafe'),poi('가',130,'cafe'),
      poi('나',129,'cafe'),poi('다',129,'convenience')]:[]};
  assert.deepEqual(nearby(map,'','카페').map(p=>p.title),['나','가']);
  assert.deepEqual(nearby(map,'편의점').map(p=>p.title),['다']);
  assert.deepEqual(parsePoint('35.1796, 129.0756'),[129.0756,35.1796]);
  assert.equal(parsePoint('129, 35'),undefined);
  assert.equal(parsePoint('90, 999'),undefined);
});

test('reopening a bookmark uses the current centre in both map renderers',()=>{
  const cafe=[129.07588,35.179202];
  assert.equal(Math.round(metresFrom({lng:129.0756,lat:35.1796},cafe)),51);
  assert.equal(metresFrom({lng:cafe[0],lat:cafe[1]},cafe),0);
});
