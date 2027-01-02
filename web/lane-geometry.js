// Build paint in the same Mercator metres as the asphalt. The marks stay
// attached to the road even when crossing an integer zoom or changing pitch.
import {roadProfile} from './field-roads.js?v=lanes3';

const R=6378137*Math.cos(35*Math.PI/180), rad=Math.PI/180;
// Neighbouring MVT buffers can decode the same vertex a few nanometres
// apart. Snap before comparing lengths or selecting a duplicate approach.
const mm=v=>Math.round(v*1000)/1000;
const xy=([lon,lat])=>[mm(R*lon*rad),mm(R*Math.asinh(Math.tan(lat*rad)))];
const lonlat=([x,y])=>[x/R/rad,Math.atan(Math.sinh(y/R))/rad];
const major=new Set(['motorway','trunk','primary','secondary','tertiary']);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

function linesOf(roads,scale) {
  const result=[],seen=new Set();
  for(const f of roads) {
    const p=f.properties,profile=roadProfile(p);
    if(!profile)continue;
    const g=f.geometry;
    const paths=g.type==='MultiLineString'?g.coordinates:g.type==='LineString'?[g.coordinates]:[];
    for(const path of paths) {
      if(path.length<2)continue;
      const points=path.map(xy);
      const key=points.map(([x,y])=>Math.round(x*10)+','+Math.round(y*10)).join(';');
      if(seen.has(key))continue;
      seen.add(key);
      const arterial=major.has(p.class),ramp=Number(p.ramp)===1||p.subclass?.endsWith('_link');
      const road={id:f.id,p,arterial,ramp,one:/^(1|-1|yes|true)$/.test(p.oneway),
        level:Number(p.layer)||(p.brunnel==='bridge'?1:0),lanes:profile.lanes,
        width:profile.asphalt*scale,length:0,segments:[],cuts:[]};
      for(let i=1;i<points.length;i++) {
        const [x,y]=points[i-1],[u,v]=points[i],dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
        if(len<.05)continue;
        road.segments.push({road,x,y,u,v,tx:dx/len,ty:dy/len,len,start:road.length});
        road.length+=len;
      }
      if(road.length)result.push(road);
    }
  }
  // Tile buffers can contain a clipped prefix of a longer copy. Keeping
  // both would give the same dashed stripe two different starting points.
  const byWay=new Map();
  function onPath(point,line){
    return line.segments.some(s=>{
      const t=clamp((point.x-s.x)*s.tx+(point.y-s.y)*s.ty,0,s.len);
      return Math.hypot(point.x-s.x-t*s.tx,point.y-s.y-t*s.ty)<.8;
    });
  }
  return result.sort((a,b)=>b.length-a.length).filter(r=>{
    if(r.id==null)return true;
    const group=byWay.get(r.id)||[];
    const end=r.segments.at(-1);
    if(group.some(other=>onPath(r.segments[0],other) &&
       onPath({x:end.u,y:end.v},other) && onPath(r.segments[Math.floor(r.segments.length/2)],other)))return false;
    group.push(r);byWay.set(r.id,group);
    return true;
  });
}

// Compare nearby segments only. MVT ways are not necessarily split at a
// junction and a tile can group many unrelated lines under one feature ID.
function neighbours(roads) {
  const grid=new Map(),pairs=[];
  for(const road of roads)for(const a of road.segments) {
    const cells=new Set(),seen=new Set(),steps=Math.ceil(a.len/40);
    for(let i=0;i<=steps;i++){
      const x=Math.floor((a.x+(a.u-a.x)*i/steps)/96),y=Math.floor((a.y+(a.v-a.y)*i/steps)/96);
      cells.add(x*1000000+y);
    }
    for(const cell of cells) {
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        for(const b of grid.get(cell+i*1000000+j)||[]) {
          if(b.road===road || seen.has(b))continue;
          seen.add(b);
          if(Math.max(Math.min(a.x,a.u),Math.min(b.x,b.u))-Math.min(Math.max(a.x,a.u),Math.max(b.x,b.u))>96 ||
             Math.max(Math.min(a.y,a.v),Math.min(b.y,b.v))-Math.min(Math.max(a.y,a.v),Math.max(b.y,b.v))>96)continue;
          pairs.push([a,b]);
        }
      }
    }
    for(const cell of cells){
      if(!grid.has(cell))grid.set(cell,[]);
      grid.get(cell).push(a);
    }
  }
  return pairs;
}

// A lane total on a single carriageway sometimes describes both directions.
// Constrain its drawn width to the space available beside the other carriageway.
// Keep the recorded lane count unchanged for the road information panel.
function fitPair(a,b,limits) {
  const r=a.road,s=b.road;
  if(!r.one||!s.one||r.ramp||s.ramp||r.level!==s.level||!r.arterial||!s.arterial||
     r.id==null||s.id==null||r.id===s.id||r.id%10!==2||s.id%10!==2)return;
  const dot=a.tx*b.tx+a.ty*b.ty;
  if(Math.abs(dot)<.98)return;
  const t=(b.x-a.x)*a.tx+(b.y-a.y)*a.ty, end=t+b.len*dot;
  const lo=Math.max(0,Math.min(t,end)),hi=Math.min(a.len,Math.max(t,end));
  if(hi-lo<14)return;
  const gap=u=>Math.abs((a.x+u*a.tx-b.x)*b.ty-(a.y+u*a.ty-b.y)*b.tx);
  const d=Math.min(gap(lo),gap(hi));
  if(d<4 || 2*d>=r.width+s.width+1)return;
  for(const [own,other] of [[r,s],[s,r]]) {
    const space=2*d-.8;
    const limit=space-Math.min(other.width,space/2);
    limits.set(own.id,Math.min(limits.get(own.id)??Infinity,limit));
  }
}

// Intersect the parametrised centreline with the other road's oriented
// rectangle, expanded by the projection of our own half width. Cut along a
// whole path, so the clear area continues through bends and short segments.
function cut(a,b) {
  const r=a.road,s=b.road;
  if(r.level>s.level || r.ramp || (!r.arterial && !r.p.lanes))return;
  const dot=a.tx*b.tx+a.ty*b.ty,cross=a.tx*b.ty-a.ty*b.tx;
  if(Math.abs(cross)<.24)return;
  const dx=a.x-b.x,dy=a.y-b.y;
  let lo=0,hi=a.len;
  function clip(at,step,min,max) {
    if(Math.abs(step)<1e-7)return at>=min && at<=max;
    const t=(min-at)/step,u=(max-at)/step;
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
    return hi>lo;
  }
  const side=r.width/2*Math.abs(cross)+.8;
  const across=(s.width+r.width*Math.abs(dot))/2+.6;
  if(!clip(dx*b.tx+dy*b.ty,dot,-side,b.len+side) ||
     !clip(dx*b.ty-dy*b.tx,cross,-across,across))return;
  const margin=s.arterial&&!s.ramp?4.5:1;
  r.cuts.push([a.start+lo-margin,a.start+hi+margin]);
}

// Use the same fitted geometry as the lane paint. Group approaches by
// world-space vertex, never by their distance from the current camera.
function crossingAnchors(roads) {
  const nodes=new Map(),candidates=[];
  function arm(road,x,y,tx,ty,len,start,sign) {
    const key=Math.round(x*10)+','+Math.round(y*10);
    if(!nodes.has(key))nodes.set(key,[]);
    nodes.get(key).push({road,x,y,tx,ty,len,start,sign});
  }
  for(const road of roads) {
    if(road.level || road.ramp || road.p.class==='motorway')continue;
    for(const {x,y,u,v,tx,ty,len,start} of road.segments) {
      arm(road,x,y,tx,ty,len,start,1);
      arm(road,u,v,-tx,-ty,len,start+len,-1);
    }
  }
  for(const arms of nodes.values()) {
    if(arms.length<3)continue;
    const used=[];
    arms.sort((a,b)=>b.road.width-a.road.width || b.len-a.len || a.tx-b.tx || a.ty-b.ty);
    for(const {road,x,y,tx,ty,len,start,sign} of arms) {
      if(!road.arterial || road.width<8 || used.some(a=>a.tx*tx+a.ty*ty>.98))continue;
      let margin=0;
      for(const other of arms) {
        const sin=Math.abs(tx*other.ty-ty*other.tx);
        if(sin<.45)continue;
        const cos=Math.abs(tx*other.tx+ty*other.ty);
        margin=Math.max(margin,(other.road.width+road.width*cos)/(2*sin));
      }
      // Place the whole stripe beyond the intersecting pavement. Short
      // connector pieces between carriageways cannot host a crossing.
      const t=margin+2.5;
      if(!margin || t+3.5>len)continue;
      used.push({tx,ty});
      candidates.push({x:x+t*tx,y:y+t*ty,tx,ty,road,at:start+sign*t});
    }
  }
  // A divided junction can yield two candidates at the same site. Resolve
  // conflicts by width and world coordinates, independent of tile order.
  candidates.sort((a,b)=>b.road.width-a.road.width || a.x-b.x || a.y-b.y);
  const accepted=[],result=[];
  for(const c of candidates) {
    const {x,y,tx,ty,road,at}=c;
    if(accepted.some(p=>(x-p.x)**2+(y-p.y)**2<36))continue;
    accepted.push(c);
    road.cuts.push([at-2.1,at+2.1]);
    result.push({point:lonlat([x,y]),tx,ty,width:road.width});
  }
  return result;
}

function clearRuns(road) {
  const runs=[];
  let pos=0;
  for(const [lo,hi] of road.cuts.sort((a,b)=>a[0]-b[0])) {
    if(lo-pos>3)runs.push([pos,lo]);
    pos=Math.max(pos,hi);
  }
  if(road.length-pos>3)runs.push([pos,road.length]);
  return runs;
}

function paint(road,scale,output) {
  if(road.ramp || (!road.arterial && !road.p.lanes))return;
  const {segments,lanes,width}=road,runs=clearRuns(road);
  if(!runs.length)return;
  const edge=width/2-.38*scale;
  const step=Math.min((road.arterial?3.6:road.p.class==='service'?2.65:3.1)*scale,(width-.8*scale)/lanes);
  const middle=road.p.forward>0 && road.p.forward<lanes?lanes-road.p.forward:Math.ceil(lanes/2);
  function stripe(offset,kind) {
    // Miter adjacent offsets at a bend and limit the miter on hairpins.
    const pts=segments.map((s,i)=>{
      const prev=segments[i-1]||s;
      const k=offset/Math.max(1,1+s.tx*prev.tx+s.ty*prev.ty);
      return [s.x+(prev.ty+s.ty)*k,s.y-(prev.tx+s.tx)*k];
    });
    const last=segments.at(-1);
    pts.push([last.u+last.ty*offset,last.v-last.tx*offset]);
    let i=0;
    const at=t=>{
      const s=segments[i],a=pts[i],b=pts[i+1],f=clamp((t-s.start)/s.len,0,1);
      return lonlat([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]);
    };
    function draw(start,end){
      if(end-start<.45)return;
      while(i+1<segments.length && segments[i+1].start<=start)i++;
      const line=[at(start)];
      while(i+1<segments.length && segments[i+1].start<end)line.push(lonlat(pts[++i]));
      line.push(at(end));
      output[kind].push(line);
    }
    for(const [lo,hi] of runs) {
      if(kind!=='divider')draw(lo,hi);
      else for(let d=Math.floor(lo/9)*9;d<hi;d+=9)draw(Math.max(lo,d),Math.min(hi,d+3.6));
    }
  }
  if(road.arterial) {stripe(-edge,'edge');stripe(edge,'edge');}
  for(let i=1;i<lanes;i++)stripe((i-lanes/2)*step,!road.one && i===middle?'center':'divider');
}

export function laneGeometry(features,scale=1,previous) {
  const roads=linesOf(features,scale),pairs=neighbours(roads),limits=new Map(),fit=new Map();
  // Keep the limit of a continuously visible way when its opposite
  // carriageway drops out of the loaded tiles. Never carry it across scales.
  if(previous)for(const [id,value] of previous)limits.set(id,value.width);
  for(const [a,b] of pairs)fitPair(a,b,limits);
  for(const r of roads)if(limits.has(r.id) && limits.get(r.id)<r.width) {
    r.width=limits.get(r.id);
    r.lanes=clamp(Math.floor((r.width-.2)/(2.7*scale)),1,r.lanes);
    fit.set(r.id,{width:r.width,lanes:r.lanes});
  }
  for(const [a,b] of pairs){cut(a,b);cut(b,a);}
  const crossings=crossingAnchors(roads);
  const lines={edge:[],center:[],divider:[]};
  for(const r of roads)paint(r,scale,lines);
  const data={type:'FeatureCollection',features:Object.entries(lines).filter(([,paths])=>paths.length)
    .map(([kind,coordinates])=>({type:'Feature',properties:{kind},geometry:{type:'MultiLineString',coordinates}}))};
  return {data,fit,crossings};
}
