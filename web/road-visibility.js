import {buildingLevels} from './building-height.js?v=level1';
import {roadProfile} from './field-roads.js?v=map-0102';

// Map tiles group hundreds of equal-height buildings into a single feature.
// Split them before applying visibility so only the obstructing footprint fades.
export const BLOCKS='bw-street-blocks';
export const GLASS='bw-street-cutaway';
export const SOLID='bw-field-buildings';
const metres=111319.4908;
const radians=Math.PI/180;
const empty={type:'FeatureCollection',features:[]};
const viewData=new WeakMap();

export const streetBlocks=map=>viewData.get(map);
export function solidBuildings(map) {
  const data=viewData.get(map);
  return data ? data.blocks.filter(f=>!data.hidden.has(f.id)) :
    map.querySourceFeatures('openmaptiles',{sourceLayer:'building'});
}

function inside([x,y],rings) {
  let result=false;
  for (const ring of rings) {
    for(let i=1;i<ring.length;i++){
      const [a,b]=ring[i-1],[c,d]=ring[i];
      if ((b>y)!==(d>y) && x<a+(c-a)*(y-b)/(d-b)) result=!result;
    }
  }
  return result;
}

// Intersect the eye-to-road segment with the vertical extent of the block
// first, then with its footprint. Preserve courtyard holes and raised floors.
function blocksRay(eye,height,target,block) {
  const {base,top,rings}=block;
  if (height<=base) return false;
  const start=Math.max(0,1-top/height),end=1-base/height;
  const [x,y]=eye,dx=target[0]-x,dy=target[1]-y;
  if (inside([x+dx*start,y+dy*start],rings)) return true;
  for (const ring of rings) for(let i=1;i<ring.length;i++) {
    const [a,b]=ring[i-1],ex=ring[i][0]-a,ey=ring[i][1]-b;
    const det=dx*ey-dy*ex;
    if (Math.abs(det)<1e-9) continue;
    const t=((a-x)*ey-(b-y)*ex)/det;
    const u=((a-x)*dy-(b-y)*dx)/det;
    if(t>=start && t<=end && u>=0 && u<=1) return true;
  }
  return false;
}

function localData(map) {
  const origin=map.getCenter(),scale=metres*Math.cos(origin.lat*radians);
  const xy=([lng,lat])=>[(lng-origin.lng)*scale,(lat-origin.lat)*metres];
  const blocks=[],bounds=[],roads=[],seen=new Set();
  const query=sourceLayer=>map.querySourceFeatures('openmaptiles',{sourceLayer});
  for(const f of query('building')) {
    const g=f.geometry,p=f.properties;
    if (['1','true'].includes(String(p.hide_3d))) continue;
    const {base,top}=buildingLevels(p);
    for(const polygon of g.type==='MultiPolygon'?g.coordinates:g.type==='Polygon'?[g.coordinates]:[]) {
      if(!polygon[0]?.length) continue;
      const [x,y]=xy(polygon[0][0]);
      if(Math.abs(x)>1250 || Math.abs(y)>1250) continue;
      const key=[polygon[0][0],polygon[0][1],polygon[0].length,base,top].join('/');
      if(seen.has(key)) continue;
      seen.add(key);
      const id=blocks.length+1;
      const rings=polygon.map(ring=>ring.map(xy));
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(const [a,b] of rings[0]) {
        x0=Math.min(a,x0); x1=Math.max(a,x1); y0=Math.min(b,y0); y1=Math.max(b,y1);
      }
      bounds.push({id,x0,x1,y0,y1,rings,base,top});
      blocks.push({type:'Feature',id,properties:{...p},geometry:{type:'Polygon',coordinates:polygon}});
    }
  }
  for (const f of query('transportation')) {
    if(!roadProfile(f.properties)) continue;
    const g=f.geometry;
    for (const line of g.type==='MultiLineString'?g.coordinates:g.type==='LineString'?[g.coordinates]:[]) {
      for(let i=1;i<line.length;i++) {
        const [x,y]=xy(line[i-1]),[u,v]=xy(line[i]);
        if(Math.min(x,u)>500 || Math.max(x,u)<-500 || Math.min(y,v)>500 || Math.max(y,v)<-500) continue;
        const dx=u-x,dy=v-y,len2=dx*dx+dy*dy;
        if(len2>1) roads.push({x,y,dx,dy,len2});
      }
    }
  }
  return {xy,blocks,bounds,roads,hidden:new Set(),stamp:null};
}

function updateSight(map,data) {
  const {lng,lat}=map.getCenter(),[x,y]=data.xy([lng,lat]);
  const pitch=map.getPitch()*radians,heading=map.getBearing()*radians;
  const focal=map.getContainer().clientHeight/(2*Math.tan(map.getVerticalFieldOfView()*radians/2));
  const distance=focal*40075016.6856*Math.cos(lat*radians)/(512*2**map.getZoom());
  const ahead=distance*Math.sin(pitch),height=distance*Math.cos(pitch);
  const eye=[x-Math.sin(heading)*ahead,y-Math.cos(heading)*ahead];
  let target=null,best=32**2;
  for(const r of data.roads) {
    const t=Math.max(0,Math.min(1,((x-r.x)*r.dx+(y-r.y)*r.dy)/r.len2));
    const u=r.x+r.dx*t,v=r.y+r.dy*t,d=(x-u)**2+(y-v)**2;
    if(d<best) {target=[u,v];best=d;}
  }
  const cut=[],fade=[];
  const left=Math.min(eye[0],x)-34,right=Math.max(eye[0],x)+34;
  const bottom=Math.min(eye[1],y)-34,above=Math.max(eye[1],y)+34;
  for(const b of data.bounds) {
    if(b.x1<left || b.x0>right || b.y1<bottom || b.y0>above) continue;
    if(height>=b.base && height<=b.top+.7 && inside(eye,b.rings)) cut.push(b.id);
    else if(blocksRay(eye,height,[x,y],b) || (target && blocksRay(eye,height,target,b))) fade.push(b.id);
  }
  const stamp=cut.join(',')+'|'+fade.join(',');
  if(data.stamp===stamp) return;
  data.stamp=stamp;
  data.hidden=new Set([...cut,...fade]);
  const member=ids=>ids.length ? ['in',['id'],['literal',ids]] : ['==',['id'],-1];
  map.setFilter(SOLID,['!',member([...data.hidden])]);
  map.setFilter(GLASS,member(fade));
}

export function attachCutaway(map) {
  let active=false,timer,dirty=true;
  const supported=map.querySourceFeatures && map.addSource && map.setFilter;
  function refresh() {
    timer=undefined;
    if(!active || !map.getLayer(SOLID) || !map.getSource(BLOCKS)) return;
    const c=map.getCenter();
    let data=viewData.get(map);
    // Batch incoming tiles while panning. Keep testing the line of sight
    // on every update without reindexing the neighbourhood for each tile.
    if(!data || (dirty && !map.isMoving()) || Math.hypot(...data.xy([c.lng,c.lat]))>200) {
      dirty=false;
      data=localData(map);
      viewData.set(map,data);
      map.getSource(BLOCKS).setData({type:'FeatureCollection',features:data.blocks});
    }
    updateSight(map,data);
  }
  function queue() {
    if(active && timer===undefined) timer=setTimeout(refresh,60);
  }
  function tiles(e) {
    if(active && e.sourceId==='openmaptiles' && e.sourceDataType==='content') {dirty=true;queue();}
  }
  function setActive(next) {
    if(!supported) return;
    active=next;
    clearTimeout(timer);timer=undefined;
    if(active) {
      if(!map.getSource(BLOCKS)) map.addSource(BLOCKS,{type:'geojson',data:empty,maxzoom:18,tolerance:0});
      dirty=true;
      queue();
    } else {
      viewData.delete(map);
      map.getSource(BLOCKS)?.setData(empty);
    }
  }
  map.on('move',queue);map.on('moveend',queue);map.on('sourcedata',tiles);
  return {setActive,destroy(){
    setActive(false);
    map.off('move',queue);map.off('moveend',queue);map.off('sourcedata',tiles);
  }};
}
