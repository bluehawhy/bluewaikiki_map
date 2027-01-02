import {buildingLevels} from './building-height.js?v=level1';
import {roadProfile} from './field-roads.js?v=lanes3';
import {enrichedRoads} from './osm-lanes.js?v=lanes3';

const SRC='bw-street-furniture';
const SHADE_SRC='bw-street-shades';
export const SHADOWS='bw-street-ground-shadows';
export const FURNITURE='bw-street-furniture-models';
const EMPTY={type:'FeatureCollection',features:[]};
const metres=111195;
function boundsToGrid(p,scale) {return [p[0]*scale,p[1]*metres];}
function poly(x,y,sx,sy,base,top,shade,orient=0) {
  const cos=Math.cos(orient),sin=Math.sin(orient);
  const outline=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([u,v])=>
    [x+u*sx*cos-v*sy*sin,y+u*sx*sin+v*sy*cos]);
  return {type:'Feature',properties:{base,top,shade},geometry:{type:'Polygon',coordinates:[outline]}};
}
// Directional contact shadows are stylized, and drawn below grade-separated
// roads. Each footprint uses one feature, avoiding dark overlapping edge strips.
export function streetShadows(buildings,center,limit=320) {
  const scale=metres*Math.cos(center.lat*Math.PI/180);
  const seen=new Set(),features=[];
  for (const building of buildings) {
    const p=building.properties||{}, g=building.geometry;
    if (['true','1'].includes(String(p.hide_3d)) || buildingLevels(p).base>1) continue;
    const polygons=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];
    const height=Math.min(60,buildingLevels(p).top);
    for (const [outer] of polygons) {
      if(!outer || outer.length<4)continue;
      const k=outer[0].map(v=>v.toFixed(6)).join(',');
      if(seen.has(k))continue;
      seen.add(k);
      const pt=outer[Math.floor((outer.length-1)/2)];
      if(Math.hypot((pt[0]-center.lng)*scale,(pt[1]-center.lat)*metres)>440)continue;
      const dx=-height*.57/scale, dy=height*.28/metres;
      // Sweep a convex hull of the two footprint positions; cap opacity so
      // this inexpensive approximation never looks like extra solid geometry.
      const points=[...outer.slice(0,-1),...outer.slice(0,-1).map(([x,y])=>[x+dx,y+dy])];
      points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const half=seq=>{
        const out=[];
        for(const q of seq) {
          while(out.length>=2 && turn(out.at(-2),out.at(-1),q)<=0)out.pop();
          out.push(q);
        }
        return out.slice(0,-1);
      };
      const hull=[...half(points),...half(points.slice().reverse())];
      if(hull.length<3)continue;
      features.push({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[[...hull,hull[0]]]}});
      if(features.length>=limit)return {...EMPTY,features};
    }
  }
  return {...EMPTY,features};
}

function inside(p,ring) {
  let within=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i],[c,d]=ring[j];
    if ((b>p[1])!==(d>p[1]) && p[0]<(c-a)*(p[1]-b)/(d-b)+a) within=!within;
  }
  return within;
}

export function streetFurniture(roads,buildings,center,{limit=85,radius=200}={}) {
  const scale=metres*Math.cos(center.lat*Math.PI/180);
  const anchor=boundsToGrid([center.lng,center.lat],scale);
  const near=(p,r=radius)=>Math.hypot(p[0]-anchor[0],p[1]-anchor[1])<r;
  const segments=[], candidates=[];
  for (const road of roads) {
    const props=road.properties||{}, profile=roadProfile(props);
    if(!profile) continue;
    const geom=road.geometry;
    const lines=geom?.type==='LineString'?[geom.coordinates]:geom?.type==='MultiLineString'?geom.coordinates:[];
    for (const line of lines) for(let i=1;i<line.length;i++) {
      const a=boundsToGrid(line[i-1],scale), b=boundsToGrid(line[i],scale);
      const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);
      if(n<.2) continue;
      const tx=dx/n,ty=dy/n,left=[-ty,tx];
      const s={a,b,n,tx,ty,width:profile.asphalt};
      if (!near(a,radius+n+30) && !near(b,radius+n+30)) continue;
      segments.push(s);
      if (profile.sidewalk<1.2 || props.brunnel==='bridge' || n<18 || !['trunk','primary','secondary','tertiary'].includes(props.class)) continue;
      // A stable grid along the longer segment axis avoids visible tile seams.
      const axis=Math.abs(tx)>Math.abs(ty)?0:1;
      const step=37*Math.abs(axis===0?tx:ty);
      const first=Math.ceil((Math.min(a[axis],b[axis])+5)/step)*step;
      for(let value=first; value<Math.max(a[axis],b[axis])-5;value+=step) {
        const t=(value-a[axis])/(b[axis]-a[axis]);
        const x=a[0]+dx*t,y=a[1]+dy*t;
        const side=(Math.round(value/step)%2)?1:-1;
        const setBack=profile.asphalt/2+profile.sidewalk*.64;
        const point=[x+left[0]*side*setBack,y+left[1]*side*setBack];
        if (near(point)) candidates.push({point,angle:Math.atan2(left[1]*side,left[0]*side),s});
      }
    }
  }
  const roofs=[];
  for (const feature of buildings) {
    const g=feature.geometry, p=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];
    for(const [rim] of p) {
      if(!rim?.length)continue;
      const hull=rim.map(q=>boundsToGrid(q,scale));
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      for (const [x,y] of hull) {minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
      if (anchor[0]+radius<minX || anchor[0]-radius>maxX || anchor[1]+radius<minY || anchor[1]-radius>maxY)continue;
      roofs.push({hull,minX,minY,maxX,maxY});
    }
  }
  candidates.sort((a,b)=>Math.hypot(a.point[0]-anchor[0],a.point[1]-anchor[1])-
    Math.hypot(b.point[0]-anchor[0],b.point[1]-anchor[1]));
  const parked=[],features=[];
  for(const {point:p,angle,s} of candidates) {
    if(parked.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<13))continue;
    if(roofs.some(r=>p[0]>r.minX && p[0]<r.maxX && p[1]>r.minY && p[1]<r.maxY && inside(p,r.hull)))continue;
    // Do not put decorative lamps on an intersection, or in a parallel road.
    if(segments.some(q=>{
      if (s===q) return false;
      const dx=p[0]-q.a[0],dy=p[1]-q.a[1];
      const l=dx*q.tx+dy*q.ty;
      return (l>-1 && l<q.n+1) && Math.abs(dx*q.ty-dy*q.tx)<q.width/2+.40;
    }))continue;
    parked.push(p);
    const [x,y]=p;
    features.push(poly(x,y,.11,.11,0,5.4,'pole',angle),
      poly(x,y,.21,.21,0,.3,'pole',angle),
      poly(x-Math.cos(angle)*.46,y-Math.sin(angle)*.46,.60,.09,5.20,5.36,'pole',angle),
      poly(x-Math.cos(angle)*.95,y-Math.sin(angle)*.95,.29,.14,5.13,5.29,'lamp',angle));
    if(parked.length>=limit) break;
  }
  for(const object of features) {
    object.geometry.coordinates[0]=object.geometry.coordinates[0].map(p=>[p[0]/scale,p[1]/metres]);
  }
  return {...EMPTY,features};
}

// The near-street view chooses the closest actual road segment and the
// direction nearest to the current view. Never snap across a neighborhood.
export function streetCamera(roads,center,bearing,maxDistance=55,lookAhead=0) {
  const scale=metres*Math.cos(center.lat*Math.PI/180);
  const here=boundsToGrid([center.lng,center.lat],scale);
  let best,score=Infinity;
  for (const feature of roads) {
    const p=feature.properties||{};
    const profile=roadProfile(p);
    if(!profile || ['bridge','tunnel'].includes(p.brunnel) || profile.sidewalk<1)continue;
    const geom=feature.geometry;
    const lines=geom?.type==='LineString'?[geom.coordinates]:geom?.type==='MultiLineString'?geom.coordinates:[];
    for (const line of lines) for(let i=1;i<line.length;i++) {
      const a=boundsToGrid(line[i-1],scale),b=boundsToGrid(line[i],scale);
      const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);
      if(n<8)continue;
      const along=Math.min(1,Math.max(0,((here[0]-a[0])*dx+(here[1]-a[1])*dy)/(n*n)));
      const point=[a[0]+along*dx,a[1]+along*dy];
      const d=Math.hypot(point[0]-here[0],point[1]-here[1]);
      const boulevard = ['primary','secondary','tertiary','trunk'].includes(p.class);
      const weight = d + (boulevard ? 0 : Math.min(85,maxDistance*.65)) + Math.max(0,30-n);
      if (d>maxDistance || weight>=score)continue;
      const sourceBearing=Math.atan2(dx,dy)*180/Math.PI;
      const delta=((sourceBearing-bearing+540)%360)-180;
      const oneWay = String(p.oneway);
      const direction = oneWay === '-1' ? -1 : ['1','yes','true'].includes(oneWay) ? 1 :
        Math.abs(delta) <= 90 ? 1 : -1;
      const tx = direction * dx / n, ty = direction * dy / n;
      // Place the eye on the road, not a focal length behind the chosen
      // segment. Offset right of the centerline onto the first travel lane.
      const divided = profile.lanes > 1 && !['1','-1','yes','true'].includes(oneWay);
      const laneWidth = Math.min(boulevard ? 3.6 : 3.1,(profile.asphalt-.8)/profile.lanes);
      const right = divided ? (profile.lanes % 2 ? 1 : .5)*laneWidth :
        (profile.lanes % 2 ? 0 : .5)*laneWidth;
      const x = point[0] + tx * lookAhead + ty * right;
      const y = point[1] + ty * lookAhead - tx * right;
      score=weight;
      best={center:[x / scale, y / metres], bearing:Math.atan2(tx,ty)*180/Math.PI};
    }
  }
  return best;
}

export function attachStreetscape(map) {
  let active=false,timer,last='';
  function update() {
    timer=undefined;
    if (!active || map.isMoving?.() || map.getZoom()<17.4) return;
    const source=map.getSource(SRC);
    if (!source) return;
    const buildings=map.querySourceFeatures('openmaptiles',{sourceLayer:'building'});
    const roads=enrichedRoads(map);
    const center=map.getCenter();
    const data=streetFurniture(roads,buildings,center), shadows=streetShadows(buildings,center);
    const stamp=JSON.stringify([data,shadows]);
    if(stamp!==last) {source.setData(data);map.getSource(SHADE_SRC)?.setData(shadows);last=stamp;}
  }
  const queue=()=>{if(active && timer===undefined)timer=setTimeout(update,130);};
  const tiles=e=>{if(e.sourceId==='openmaptiles'||e.sourceId==='bw-road-paint')queue();};
  function setActive(value) {
    active=value;
    if (!map.querySourceFeatures || !map.addSource) return;
    if (!value) {
      clearTimeout(timer);timer=undefined;
      if(map.getLayer(FURNITURE)) map.setLayoutProperty(FURNITURE,'visibility','none');
      if(map.getLayer(SHADOWS)) map.setLayoutProperty(SHADOWS,'visibility','none');
      if(last) {map.getSource(SRC)?.setData(EMPTY);map.getSource(SHADE_SRC)?.setData(EMPTY);}
      last='';return;
    }
    if(!map.getSource('openmaptiles'))return;
    if(!map.getSource(SRC)) {last='';map.addSource(SRC,{type:'geojson',data:EMPTY,maxzoom:20,tolerance:0});}
    if(!map.getSource(SHADE_SRC)) map.addSource(SHADE_SRC,{type:'geojson',data:EMPTY,maxzoom:19});
    if(!map.getLayer(SHADOWS)) map.addLayer({id:SHADOWS,source:SHADE_SRC,minzoom:17.4,type:'fill',
      layout:{visibility:'none'},paint:{'fill-color':'#455462','fill-opacity':.23}},
      map.getLayer('bw-street-sidewalk')?'bw-street-sidewalk':undefined);
    map.setLayoutProperty(SHADOWS,'visibility','visible');
    if(!map.getLayer(FURNITURE)) map.addLayer({id:FURNITURE,source:SRC,minzoom:17.4,type:'fill-extrusion',
      layout:{visibility:'none'},paint:{
        'fill-extrusion-color':['match',['get','shade'],'lamp','#e6d9b8','#65747a'],
        'fill-extrusion-base':['get','base'],'fill-extrusion-height':['get','top'],
        'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':false,
      }},map.getLayer('major-place-labels')?'major-place-labels':undefined);
    map.setLayoutProperty(FURNITURE,'visibility','visible');queue();
  }
  map.on('moveend',queue);map.on('sourcedata',tiles);
  return {setActive,lookDownRoad(camera={}, lookAhead=0) {
    if(!active || !map.querySourceFeatures) return false;
    const view=streetCamera(enrichedRoads(map),
      map.getCenter(),map.getBearing(),55,lookAhead);
    if(!view) return false;
    map.easeTo({...view,...camera,duration:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?0:420});
    return true;
  },destroy(){
    setActive(false);map.off('moveend',queue);map.off('sourcedata',tiles);
    if(map.getLayer(FURNITURE))map.removeLayer(FURNITURE);
    if(map.getLayer(SHADOWS))map.removeLayer(SHADOWS);
    if(map.getSource(SRC) && map.removeSource)map.removeSource(SRC);
    if(map.getSource(SHADE_SRC) && map.removeSource)map.removeSource(SHADE_SRC);
  }};
}
