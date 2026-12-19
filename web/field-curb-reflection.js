import {roadProfile} from './field-roads.js?v=street-20261217f';
import {enrichedRoads} from './osm-lanes.js?v=20261217f';

export const NIGHT_SIGN_COLORS=['#19dafd','#ff448d','#ffb33f','#28f9d1','#ff584f'];
const M=111195, SRC='bw-curb-reflection-source', LAYER='bw-curb-reflection';
const EMPTY={type:'FeatureCollection',features:[]};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// Project lit ground-floor signs onto the nearest facing surface road.
// Cross-sections are bounded by the same asphalt width used by the road renderer.
export function curbReflections(windows, roads, center) {
  const scale=M*Math.cos(center.lat*Math.PI/180);
  const to=([lon,lat])=>[(lon-center.lng)*scale,(lat-center.lat)*M];
  const from=([x,y])=>[center.lng+x/scale,center.lat+y/M];
  const segments=[];
  for (const {geometry,properties:p={}} of roads) {
    const profile=roadProfile(p);
    if (!profile || ['bridge','tunnel'].includes(p.brunnel) || profile.sidewalk<1) continue;
    const lines=geometry?.type==='LineString'?[geometry.coordinates]:
      geometry?.type==='MultiLineString'?geometry.coordinates:[];
    for(const pts of lines) for(let i=1;i<pts.length;i++) {
      const a=to(pts[i-1]),b=to(pts[i]), dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);
      if(n<7 || Math.hypot(...a)>n+220)continue;
      segments.push({a,n,tx:dx/n,ty:dy/n,half:profile.asphalt/2});
    }
  }
  const used=new Set(),features=[];
  for (const {geometry,properties:p={}} of windows) {
    if(!p.storefront || !p.sign || p.band || !geometry?.coordinates?.[0]?.[2])continue;
    const [a,,b]=geometry.coordinates[0], pt=to([(a[0]+b[0])/2,(a[1]+b[1])/2]);
    if(Math.hypot(...pt)>160)continue;
    const heading=p.aspect*Math.PI/180, nx=Math.sin(heading),ny=Math.cos(heading);
    let best, min=Infinity;
    for(const s of segments) {
      const x=pt[0]-s.a[0],y=pt[1]-s.a[1],t=x*s.tx+y*s.ty, off=-x*s.ty+y*s.tx;
      const d=Math.abs(off)-s.half, side=Math.sign(off);
      if(t<2 || t>s.n-2 || d<.5 || d>21)continue;
      if((nx*s.ty-ny*s.tx)*side<.53 || d>=min)continue;
      min=d;best={s,t,side};
    }
    if(!best)continue;
    const {s,t,side}=best;
    const hash=pt.map(v=>Math.round(v/3)).join(',');
    if(used.has(hash))continue;
    used.add(hash);
    const color=NIGHT_SIGN_COLORS[p.tint]??NIGHT_SIGN_COLORS[0];
    const point=(along,cross)=>from([s.a[0]+s.tx*along-s.ty*cross*side,s.a[1]+s.ty*along+s.tx*cross*side]);
    const reach=Math.min(s.half*1.56,13)*(.78+.22*(1-min/21));
    for(let k=0;k<8;k++) {
      const x=k/8, y=(k+1)/8;
      const fromEdge=q=>s.half-.24-q*reach;
      const width=q=>1.05+q*1.5+Math.abs(Math.sin(k*2+t))*.42;
      const t1=width(x),t2=width(y);
      const ring=[point(clamp(t-t1,.1,s.n-.1),fromEdge(x)),point(clamp(t+t1,.1,s.n-.1),fromEdge(x)),
        point(clamp(t+t2,.1,s.n-.1),fromEdge(y)),point(clamp(t-t2,.1,s.n-.1),fromEdge(y))];
      features.push({type:'Feature',properties:{color,opacity:(.24+.33*(1-min/21))*(1-x)**1.42*(k%2===0?1:.83)},geometry:{type:'Polygon',coordinates:[[...ring,ring[0]]]}});
    }
    if(used.size>=48)break;
  }
  return {...EMPTY,features};
}

export function attachCurbReflections(map,before) {
  let enabled=false, windows=[], stamp;
  function update(data) {
    if(data)windows=data;
    if (!enabled || !map.getSource('openmaptiles') || !map.querySourceFeatures) return;
    if(!map.getSource(SRC)) {stamp=undefined;map.addSource(SRC,{type:'geojson',data:EMPTY,maxzoom:20,tolerance:0});}
    if(!map.getLayer(LAYER)) map.addLayer({id:LAYER,source:SRC,type:'fill',minzoom:17.4,
      paint:{'fill-color':['to-color',['get','color']],'fill-opacity':['get','opacity'],'fill-antialias':true}},map.getLayer(before)?before:undefined);
    map.setLayoutProperty(LAYER,'visibility','visible');
    const geometry=curbReflections(windows,enrichedRoads(map),map.getCenter());
    const key=JSON.stringify(geometry);
    if(key!==stamp){map.getSource(SRC).setData(geometry);stamp=key;}
  }
  return {update,setEnabled(value){
    enabled=value;
    if(value)update();
    else if(map.getLayer(LAYER))map.setLayoutProperty(LAYER,'visibility','none');
  },destroy(){
    if(map.getLayer(LAYER))map.removeLayer(LAYER);
    if(map.getSource(SRC))map.removeSource(SRC);
  }};
}
