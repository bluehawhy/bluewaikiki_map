import test from 'node:test';
import assert from 'node:assert/strict';
import {accuracyCircle,positionData,singleLocation,locationPolicyAllows} from '../web/user-location.js';

test('location is requested only on click and a second click does not start a parallel fix',()=>{
  // 목적/방법: 브라우저 위치 콜백을 모의해 요청 초기화, 중복 방지 및 1회 표시를 확인.
  let calls=0,done, result;
  const loc=singleLocation({getCurrentPosition(ok,_,opts){calls++;done=ok;assert.equal(opts.timeout,12000);}},
    {start(){},found(v){result=v;},failed(){assert.fail();}});
  assert.equal(calls,0);
  loc.request();loc.request();assert.equal(calls,1);
  done({coords:{longitude:126.5,latitude:33.5,accuracy:20}});
  assert.deepEqual(result,{center:[126.5,33.5],accuracy:20});
  loc.request();assert.equal(calls,2);
});
test('denied, invalid and cleared requests never publish a position',()=>{
  // 목적/방법: 거절, 허용 범위 오류, 화면을 떠난 뒤 도착한 오래된 콜백을 검사.
  const statuses=[];let done,fail;
  const loc=singleLocation({getCurrentPosition(a,b){done=a;fail=b;}},
    {start(){},found(){assert.fail();},failed(n){statuses.push(n);}});
  loc.request();fail({code:1});
  loc.request();done({coords:{longitude:200,latitude:0,accuracy:15}});
  loc.request();loc.clear();done({coords:{longitude:126.5,latitude:33.5,accuracy:20}});
  assert.deepEqual(statuses,[1,2]);
  assert.equal(positionData({longitude:126,latitude:NaN,accuracy:1}),null);
});
test('accuracy uses a geographic radius in metres',()=>{
  // 목적/방법: 오차 100m의 북쪽 끝까지의 거리와 다각형 닫힘 확인.
  const origin=[126.5,33.5],ring=accuracyCircle(origin,100).features[0].geometry.coordinates[0];
  assert.equal(ring.length,49);assert.deepEqual(ring[0],ring.at(-1));
  assert.ok(Math.abs((ring[0][1]-origin[1])*111195-100)<.1);
  assert.equal(accuracyCircle(origin,0).features.length,0);
});

test('denied website policy never calls browser location',()=>{
  // 목적/방법: 사이트 헤더가 막은 경우 위치 프롬프트나 좌표 수집이 없는지 확인.
  assert.equal(locationPolicyAllows({featurePolicy:{allowsFeature:()=>false}}),false);
  const loc=singleLocation({getCurrentPosition(){assert.fail();}},
    {start(){assert.fail();},found(){assert.fail();},failed(v){assert.equal(v,'policy');},allows:()=>false});
  loc.request();
});
