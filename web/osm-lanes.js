// OpenStreetMap lane totals, matched to OpenFreeMap's verified per-way MVT id.
// All users download the same fixed public files; no location goes in requests.
const INDEX=new URL('./data/osm-lanes/manifest.json?v=261211',import.meta.url);
const SOURCE='openmaptiles', SOURCE_LAYER='transportation';
let loading;

export function decodeLaneIndex(bytes) {
  if(bytes[0]!==66||bytes[1]!==87||bytes[2]!==76||bytes[3]!==49)throw Error('Invalid lane index');
  let offset=4;
  const read=()=>{
    let value=0,scale=1;
    while(offset<bytes.length && scale<=2**49) {
      const b=bytes[offset++];
      value+=(b&127)*scale;
      if(b<128)return value;
      scale*=128;
    }
    throw Error('Invalid lane index record');
  };
  const count=read(), index=new Map();
  if(count>2000000)throw Error('Invalid lane index length');
  let id=0;
  for(let i=0;i<count;i++){
    const delta=read(), code=read(), total=Math.floor(code/32), forward=code%32;
    if(!delta || total<1 || total>16 || forward>=total)throw Error('Invalid lane index record');
    id+=delta;index.set(id,{total,forward});
  }
  if(offset!==bytes.length)throw Error('Invalid lane index trailer');
  return index;
}

// This dataset encodes OSM ways as 10 × way-id + 2. Ignore non-way MVT
// ids and those not in the original snapshot (merged/new/other geometry).
export function osmWayId(featureId) {
  const id=Number(featureId);
  return Number.isSafeInteger(id) && id>=12 && id%10===2 ? (id-2)/10 : null;
}

export function enrichedRoads(map) {
  const roads=map.querySourceFeatures(SOURCE,{sourceLayer:SOURCE_LAYER});
  const seen=new Map();
  return roads.map(f=>{
    if(osmWayId(f.id)===null || !map.getFeatureState) return f;
    if(!seen.has(f.id))seen.set(f.id,map.getFeatureState({source:SOURCE,sourceLayer:SOURCE_LAYER,id:f.id}));
    const state=seen.get(f.id);
    if(!state?.bwLanes && !state?.bwFit)return f;
    return {geometry:f.geometry,id:f.id,properties:{...f.properties,
      lanes:state.bwDrawLanes??state.bwLanes,bwWidth:state.bwFit}};
  });
}
export async function loadIndex() {
  if(!loading) loading=(async()=>{
    const meta=await fetch(INDEX,{credentials:'same-origin'});
    if(!meta.ok)throw Error('Lane index unavailable');
    const manifest=await meta.json();
    const chunks=await Promise.all(manifest.chunks.map(async path=>{
      const res=await fetch(new URL(path,INDEX),{credentials:'same-origin'});
      if(!res.ok)throw Error('Lane index unavailable');
      return new Uint8Array(await res.arrayBuffer());
    }));
    const merged=new Uint8Array(chunks.reduce((n,a)=>n+a.length,0));
    let offset=0;for(const chunk of chunks){merged.set(chunk,offset);offset+=chunk.length;}
    return decodeLaneIndex(merged);
  })().catch(()=>{loading=undefined;return null;});
  return loading;
}

export function attachOsmLanes(map) {
  let active=false,index,timer,seen=new Set(),style;
  const refresh=()=>{
    timer=undefined;
    if(!active || !index || map.isMoving?.() || !map.getSource(SOURCE))return;
    const currentIds=new Set();
    for(const f of map.querySourceFeatures(SOURCE,{sourceLayer:SOURCE_LAYER})){
      const row=index.get(osmWayId(f.id));
      if(!row || currentIds.has(f.id))continue;
      currentIds.add(f.id);
      if(!seen.has(f.id)) map.setFeatureState({source:SOURCE,sourceLayer:SOURCE_LAYER,id:f.id},
        {bwLanes:row.total,bwForward:row.forward});
    }
    for(const id of seen) if(!currentIds.has(id)) {
      const target={source:SOURCE,sourceLayer:SOURCE_LAYER,id};
      map.removeFeatureState(target,'bwLanes');map.removeFeatureState(target,'bwForward');
    }
    seen=currentIds;
  };
  const queue=()=>{if(active && timer===undefined)timer=setTimeout(refresh,75);};
  const tiles=e=>{if(e.sourceId===SOURCE && e.sourceDataType==='content')queue();};
  function setActive(value) {
    active=value;
    if(!map.setFeatureState || !map.querySourceFeatures) return;
    if (value) {
      const next=map.getSource(SOURCE);
      if(style!==next){seen=new Set();style=next;}
      if(index) queue();else loadIndex().then(data=>{index=data;queue();});
    } else {
      clearTimeout(timer);timer=undefined;
    }
  }
  map.on('sourcedata',tiles);map.on('moveend',queue);
  return {setActive,destroy(){setActive(false);map.off('sourcedata',tiles);map.off('moveend',queue);}};
}
