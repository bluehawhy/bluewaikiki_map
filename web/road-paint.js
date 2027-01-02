import {laneGeometry} from './lane-geometry.js?v=lanes3';
import {loadIndex,osmWayId} from './osm-lanes.js?v=lanes3';
import {MARKS,PLAN_ZOOM,roadProfile} from './field-roads.js?v=lanes3';

// Retain the previous geometry while new tiles arrive. Zoom and rotation do
// not change paint positions. Coalesce updates instead of queuing every pinch.
function nearbyPaths(g,area) {
  const paths=g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[];
  const kept=[];
  for(const line of paths) {
    for(let i=1;i<line.length;i++) {
      const [x,y]=line[i-1],[u,v]=line[i];
      if(Math.min(x,u)<=area.e && Math.max(x,u)>=area.w &&
         Math.min(y,v)<=area.n && Math.max(y,v)>=area.s) {
        kept.push(line);break;
      }
    }
  }
  return kept.length?{type:'MultiLineString',coordinates:kept}:null;
}

// Keep a margin around the screen and quantize its centre. Small pans and
// close zooms share one set of roads, including all vertices of each curve.
function coverage({lng,lat},container,zoom) {
  const m=111319.49,k=m*Math.cos(lat*Math.PI/180);
  const x=Math.round(lng*m/200)*200/m,y=Math.round(lat*m/200)*200/m;
  const pixels=Math.hypot(container.clientWidth,container.clientHeight);
  const radius=Math.min(3200,Math.max(700,Math.ceil(pixels*78271.52*Math.cos(lat*Math.PI/180)/2**(Math.floor(zoom)+1)/400)*400+300));
  return {w:x-radius/k,e:x+radius/k,s:y-radius/m,n:y+radius/m};
}

export function preparePaint(read,apply) {
  let timer,worker,pending,busy=false,stopped=false,index,ready=false,last;
  const finish=result=>{
    busy=false;
    if(stopped)return;
    if(pending) run();
    else apply(result);
  };
  function run() {
    const job=pending;
    pending=null;
    busy=true;
    if(worker) {
      worker.onmessage=e=>finish(e.data);
      worker.onerror=()=>{
        worker.terminate();
        worker=null;
        if(!stopped)finish(laneGeometry(job.features,job.scale));
      };
      worker.postMessage(job);
    } else finish(laneGeometry(job.features,job.scale));
  }
  function update(){
    timer=undefined;
    if(!ready || stopped)return;
    const input=read();
    if(!input)return;
    const {features,scale,center,container,zoom}=input;
    const area=coverage(center,container,zoom);
    const roads=[];
    for(const f of features) {
      if(!roadProfile(f.properties))continue;
      const geometry=nearbyPaths(f.geometry,area);
      if(!geometry)continue;
      const row=index?.get(osmWayId(f.id));
      const properties=row?{...f.properties,lanes:row.total,forward:row.forward}:f.properties;
      roads.push({id:f.id,properties,geometry});
    }
    if(!roads.length)return;
    roads.sort((a,b)=>a.id-b.id);
    const key=JSON.stringify([scale,roads]);
    if(key===last)return;
    last=key;
    pending={features:roads,scale};
    if(!busy)run();
  }
  function queue(){
    if(!stopped && !timer)timer=setTimeout(update,95);
  }
  try {worker=new Worker(new URL('./lane-worker.js?v=lanes3',import.meta.url),{type:'module'});}
  catch { /* Fall back to the same geometry on the UI thread. */ }
  loadIndex().then(data=>{
    index=data;ready=true;queue();
  });
  return {queue,reset(){last=null;queue();},destroy(){
    stopped=true;clearTimeout(timer);worker?.terminate();
  }};
}

export function attachPaint(map,getScale) {
  let previous=new Map(),source,deferred;
  const prepare=preparePaint(()=>{
    if(!source || !map.querySourceFeatures || map.getZoom()<PLAN_ZOOM-.5 || map.isMoving())return;
    return {center:map.getCenter(),container:map.getContainer(),zoom:map.getZoom(),
      features:map.querySourceFeatures('openmaptiles',{sourceLayer:'transportation'}),scale:getScale()};
  },publish);
  function publish({data,fit}){
    if(map.isMoving()){deferred={data,fit};return;}
    if(!source || source!==map.getSource(MARKS))return;
    const target=id=>({source:'openmaptiles',sourceLayer:'transportation',id});
    for(const [id,value] of fit) {
      if(previous.get(id)?.width!==value.width || previous.get(id)?.lanes!==value.lanes)
        map.setFeatureState(target(id),{bwFit:value.width,bwDrawLanes:value.lanes});
    }
    for(const id of previous.keys())if(!fit.has(id)){
      map.removeFeatureState(target(id),'bwFit');
      map.removeFeatureState(target(id),'bwDrawLanes');
    }
    previous=fit;
    source.setData(data);
  }
  function idle(){
    if(deferred){
      publish(deferred);deferred=undefined;
    }
    prepare.queue();
  }
  const tiles=e=>{
    if(e.sourceId==='openmaptiles' && e.sourceDataType==='content')prepare.queue();
  };
  map.on('sourcedata',tiles);
  map.on('moveend',idle);
  map.on('load',prepare.queue);
  return {install(){
    if(!map.getSource(MARKS))map.addSource(MARKS,{type:'geojson',maxzoom:18,
      tolerance:0,buffer:8,data:{type:'FeatureCollection',features:[]}});
    source=map.getSource(MARKS);
    previous=new Map();deferred=undefined;
    prepare.reset();
  },queue:prepare.queue,destroy(){
    map.off('sourcedata',tiles);map.off('moveend',idle);map.off('load',prepare.queue);
    prepare.destroy();
  }};
}
