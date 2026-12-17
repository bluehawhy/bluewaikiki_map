import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {decodeLaneIndex,osmWayId} from '../web/osm-lanes.js';

test('published ODbL lane index joins verified tile way IDs and contains declared records',()=>{
  // 목적/방법: 배포 데이터 전체를 복호화하고 광주 타일의 실제 way ID 두 개와 연결.
  const dir=new URL('../web/data/osm-lanes/',import.meta.url);
  const meta=JSON.parse(readFileSync(new URL('manifest.json',dir)));
  const data=decodeLaneIndex(Buffer.concat(meta.chunks.map(name=>readFileSync(new URL(name,dir)))));
  assert.equal(data.size,meta.ways);
  assert.equal(data.get(osmWayId(5016582662)).total,4);
  assert.equal(data.get(osmWayId(3204769902)).total,4);
  assert.equal(data.has(osmWayId(2303967532)),false);
  assert.equal(osmWayId(12345),null);
  assert.throws(()=>decodeLaneIndex(Uint8Array.of(66,87,76,49,1,254)),/Invalid lane index/);
});
