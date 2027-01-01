import test from 'node:test';
import assert from 'node:assert/strict';
import {curbReflections, NIGHT_SIGN_COLORS} from '../web/field-curb-reflection.js';
import {streetCamera} from '../web/field-streetscape.js';

const center={lng:129.0756,lat:35.1796};
const m=111195, sx=m*Math.cos(center.lat*Math.PI/180);
const pt=(x,y)=>[center.lng+x/sx,center.lat+y/m];
const road=(brunnel='')=>({properties:{class:'primary',brunnel},geometry:{type:'LineString',coordinates:[pt(-100,0),pt(100,0)]}});
const window=(y,aspect,sign=true,band=false)=>({properties:{storefront:true,sign,aspect,tint:0,band},
  geometry:{type:'Polygon',coordinates:[[pt(-1,y),pt(1,y),pt(1,y),pt(-1,y),pt(-1,y)]]}});

test('a facing sign makes only same-colour curb reflections inside asphalt',()=>{
  const f=curbReflections([window(16,180)],[road()],center).features;
  assert.equal(f.length,8);
  for(const entry of f) {
    assert.equal(entry.properties.color,NIGHT_SIGN_COLORS[0]);
    assert.ok(entry.geometry.coordinates[0].every(([,lat])=>Math.abs((lat-center.lat)*m)<12.2));
  }
  assert.ok(f[0].properties.opacity>f.at(-1).properties.opacity);
});

test('no airborne, unlit, wrong-facing, distant or duplicate sign reflections',()=>{
  const blank=curbReflections([window(16,0),window(80,180),window(16,180,false),window(16,180,true,true)],[road()],center);
  assert.deepEqual(blank.features,[]);
  assert.deepEqual(curbReflections([window(16,180)],[road('bridge'),road('tunnel')],center).features,[]);
  const duplicate=curbReflections([window(16,180),window(16,180)],[road()],center);
  assert.equal(duplicate.features.length,8);
});

test('camera finds a near ground-level road and never snaps to bridges or tunnels',()=>{
  const from={lng:center.lng,lat:pt(0,45)[1]};
  const cam=streetCamera([road()],from,87,85);
  assert.ok(cam&&Math.abs(cam.bearing-90)<.1);
  // Eastbound eye sits half a lane to the right of the centreline.
  assert.ok(Math.abs((cam.center[1]-center.lat)*m+1.8)<.01);
  assert.equal(streetCamera([road()],from,87,20),undefined);
  assert.equal(streetCamera([road('bridge'),road('tunnel')],from,87,85),undefined);
});
