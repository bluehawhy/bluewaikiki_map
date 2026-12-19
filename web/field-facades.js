// Window geometry is illustrative: real footprints, synthetic window placement.
// Render thin outward strips as ordinary extrusions so the building depth buffer
// hides windows on the far wall. No canvas over the map or new remote assets.
import {NIGHT_SIGN_COLORS} from './field-curb-reflection.js?v=20261219-curb';
export const FACADE_ID = 'bw-field-window-glass';
const SOURCE = 'bw-field-facades';
const METRES = 111195;
const EMPTY = {type:'FeatureCollection',features:[]};
const normalized = angle => ((angle % 360) + 360) % 360;
const keyAt = p => p.slice(0,2).map(x => Math.round(x * 1e7)).join(':');
const mix = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const bounded = (val,fallback) => val != null && Number.isFinite(Number(val)) ? Number(val) : fallback;

// Ray vs nearby outline bounds. Distances and heights are in metres.
export function reflectedNeighbour(bounds, own, x,y,z,nx,ny,bearing,pitch) {
  const angle=bearing*Math.PI/180, vx=-Math.sin(angle), vy=-Math.cos(angle);
  const facing=nx*vx+ny*vy;
  if (facing<=.04) return 0;
  const dx=2*facing*nx-vx, dy=2*facing*ny-vy;
  const rise=Math.tan((90-Math.min(85,Math.max(65,pitch)))*Math.PI/180);
  let nearest=90, contrast=0;
  for (const b of bounds) {
    if (b.key===own || b.high<z) continue;
    let lo=1, hi=nearest;
    if (Math.abs(dx)<1e-6) {if (x<b.x0 || x>b.x1) continue;}
    else {const a=(b.x0-x)/dx,c=(b.x1-x)/dx;lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));}
    if (Math.abs(dy)<1e-6) {if (y<b.y0 || y>b.y1) continue;}
    else {const a=(b.y0-y)/dy,c=(b.y1-y)/dy;lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));}
    const reflectedHeight=z+lo*rise;
    if (lo<=hi && b.low<=reflectedHeight && b.high>=reflectedHeight) {
      nearest=lo; contrast=1-lo/110;
    }
  }
  return Math.round(contrast*4)/4;
}

export function facadeWindows(buildings, origin, {limit = 2400, radius = 330, bearing=0, pitch=85} = {}) {
  const xScale = METRES * Math.cos(origin.lat * Math.PI/180);
  const distance = p => Math.hypot((p[0]-origin.lng)*xScale,(p[1]-origin.lat)*METRES);
  const edges = new Map(), bounds=new Map();
  const xy=p=>[(p[0]-origin.lng)*xScale,(p[1]-origin.lat)*METRES];
  for (const feature of buildings) {
    if (['true','1'].includes(String(feature.properties?.hide_3d))) continue;
    const geom=feature.geometry;
    const polygons=geom?.type==='Polygon'?[geom.coordinates]:geom?.type==='MultiPolygon'?geom.coordinates:[];
    const low=Math.max(0,bounded(feature.properties?.render_min_height,0));
    const high=Math.max(low+2,bounded(feature.properties?.render_height,6));
    if (high-low<5) continue;
    for (const [rim] of polygons) {
      if (!rim || rim.length<4) continue;
      const [ox,oy]=rim[0];
      let area=0;
      for (let i=0;i<rim.length-1;i++) {
        const [x,y]=rim[i], [xx,yy]=rim[i+1];
        area+=(x-ox)*(yy-oy)-(xx-ox)*(y-oy);
      }
      if (!area) continue;
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for (const p of rim) {const [x,y]=xy(p); x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
      const own=[x0,y0,x1,y1,low,high].map(n=>Math.round(n*5)).join(':');
      if (Math.hypot((x0+x1)/2,(y0+y1)/2)<radius+100) bounds.set(own,{key:own,x0,y0,x1,y1,low,high});
      for (let i=0;i<rim.length-1;i++) {
        const a=rim[i], b=rim[i+1], mid=mix(a,b,.5), d=distance(mid);
        const dx=(b[0]-a[0])*xScale, dy=(b[1]-a[1])*METRES, len=Math.hypot(dx,dy);
        if (d>radius || len<3.8 || len>160) continue;
        const key=[keyAt(a),keyAt(b)].sort().join('/');
        if (edges.has(key)) continue;
        const nx=Math.sign(area)*dy/len, ny=-Math.sign(area)*dx/len;
        edges.set(key,{a,b,len,nx,ny,low,high,d,own});
      }
    }
  }
  const features=[];
  for (const {a,b,len,nx,ny,low,high,d,own} of [...edges.values()].sort((a,b)=>a.d-b.d)) {
    const count=Math.min(22,Math.floor(len/(d<160?3.7:5.1)));
    const width=Math.min(2.75,len/Math.max(1,count)*.66);
    const aspect=normalized(Math.atan2(nx,ny)*180/Math.PI);
    const outward=(p,ds)=>[p[0]+nx*ds/xScale,p[1]+ny*ds/METRES];
    const [mx,my]=xy(mix(a,b,.5));
    const neighbours=[...bounds.values()].filter(b=>b.key!==own&&b.x0<mx+len/2+90&&b.x1>mx-len/2-90
      &&b.y0<my+len/2+90&&b.y1>my-len/2-90).slice(0,180);
    for (let floor=low+1.45; floor+1.1<high-.3 && floor<low+70; floor+=3.15) {
      for (let j=0;j<count;j++) {
        const c=(j+.5)/count, p=mix(a,b,c-width/(2*len)), q=mix(a,b,c+width/(2*len));
        const quad=[outward(p,.08),outward(q,.08),outward(q,.25),outward(p,.25)];
        const geometry={type:'Polygon',coordinates:[[...quad,quad[0]]]};
        const top=Math.min(high-.25,floor+1.82), split=top-(top-floor)*.35;
        const tint=(j+Math.round(len+floor*2))%5;
        const [x,y]=xy(outward(mix(p,q,.5),.34));
        const shade=reflectedNeighbour(neighbours,own,x,y,(floor+split)/2,nx,ny,bearing,pitch);
        const upperShade=reflectedNeighbour(neighbours,own,x,y,(split+top)/2,nx,ny,bearing,pitch);
        features.push({type:'Feature',geometry,properties:{floor,top:split,aspect,tint,band:false,shade,storefront:floor<low+2&&low<2,sign:j%4===1}});
        if (features.length>=limit) return {...EMPTY,features};
        features.push({type:'Feature',geometry,properties:{floor:split,top,aspect,tint,band:true,shade:upperShade,storefront:floor<low+2&&low<2,sign:j%4===1}});
        if (features.length>=limit) return {...EMPTY,features};
      }
    }
  }
  return {...EMPTY,features};
}

export function glassPaint(bearing, shiny, neon = false) {
  if(neon) return ['case',
    ['all',['get','storefront'],['get','sign']],
      ['match',['get','tint'],0,NIGHT_SIGN_COLORS[0],1,NIGHT_SIGN_COLORS[1],2,NIGHT_SIGN_COLORS[2],3,NIGHT_SIGN_COLORS[3],NIGHT_SIGN_COLORS[4]],
    ['get','storefront'],['case',['get','band'],'#6584aa','#142a42'],
    ['match',['get','tint'],0,'#a68a64',1,'#293d57',2,'#131e31',3,'#43516e','#172841']];

  const d=['abs',['-',['get','aspect'],normalized(bearing+180)]];
  const angle=['min',d,['-',360,d]];
  const shade=['number',['get','shade'],0];
  const sky=['case',['get','band'],
    ['interpolate',['linear'],angle,0,'#fff5e4',30,'#f0faff',61,'#baecff',82,'#e1f3ff',112,'#7096b2',180,'#455969'],
    ['interpolate',['linear'],angle,0,'#b5dcf2',26,'#b4def3',
      55,['match',['get','tint'],0,'#dceefa',1,'#bbdcf6',2,'#91b7d2','#7ba6c4'],
      82,'#a3d2e5',112,'#426781',180,'#354c62']];
  const street=['interpolate',['linear'],shade,0,sky,.95,['case',['get','band'],'#506d7d','#263e50']];
  return ['case', ['!', shiny], '#345064', street];
}

export function attachFacades(map,{onWindows=()=>{}}={}) {
  let active=false, shiny=true, neon=false, timer, last='', paintedBearing;
  function refresh() {
    timer=undefined;
    if (!active || map.isMoving?.() || !map.getLayer(FACADE_ID)) return;
    const source=map.getSource(SOURCE);
    const center=map.getCenter();
    // The center of a pitched map is not the eye: cover the visible foreground
    // and nearby horizon, while capping geometry for phone GPUs.
    const data=facadeWindows(map.querySourceFeatures('openmaptiles',{sourceLayer:'building'}),center,{bearing:map.getBearing(),pitch:map.getPitch()});
    const stamp=JSON.stringify(data);
    if (stamp!==last) {source.setData(data);last=stamp;}
    onWindows(data);
  }
  function glint() {
    const bearing=Math.round(map.getBearing()/3)*3;
    if (active && shiny && !neon && paintedBearing!==bearing && map.getLayer(FACADE_ID)) {
      paintedBearing=bearing;
      map.setPaintProperty(FACADE_ID,'fill-extrusion-color',glassPaint(bearing,true));
    }
  }
  function queue() {
    if (!active || timer!==undefined) return;
    timer=setTimeout(refresh,100);
  }
  function dataLoaded(event) {if (event.sourceId==='openmaptiles') queue();}
  function setActive(next) {
    active=next;
    if (!map.querySourceFeatures || !map.addSource) return;
    clearTimeout(timer);timer=undefined;
    if (!next) {
      if (map.getLayer(FACADE_ID)) map.setLayoutProperty(FACADE_ID,'visibility','none');
      if (last) map.getSource(SOURCE)?.setData(EMPTY);
      last='';
      onWindows(EMPTY);
      return;
    }
    if (!map.getSource(SOURCE)) {
      last='';
      map.addSource(SOURCE,{type:'geojson',data:EMPTY,tolerance:0,maxzoom:20});
    }
    if (!map.getLayer(FACADE_ID)) {
      map.addLayer({id:FACADE_ID,source:SOURCE,type:'fill-extrusion',minzoom:16.7,
        layout:{visibility:'none'},paint:{
          'fill-extrusion-color':glassPaint(map.getBearing(),shiny,neon),
          'fill-extrusion-color-transition':{duration:80,delay:0},
          'fill-extrusion-base':['get','floor'],'fill-extrusion-height':['get','top'],
          'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':false,
        }},map.getLayer('major-place-labels')?'major-place-labels':undefined);
    }
    map.setLayoutProperty(FACADE_ID,'visibility','visible');queue();
  }
  map.on('moveend',queue);map.on('sourcedata',dataLoaded);map.on('rotate',glint);
  return {setActive,setNeon(value) {
    neon=value; if(map.getLayer(FACADE_ID)) map.setPaintProperty(FACADE_ID,'fill-extrusion-color',glassPaint(map.getBearing(),shiny,neon));
  },setReflections(value) {
    shiny=value;
    if (map.getLayer(FACADE_ID)) map.setPaintProperty(FACADE_ID,'fill-extrusion-color',glassPaint(map.getBearing(),shiny,neon));
  },destroy() {
    setActive(false);map.off('moveend',queue);map.off('sourcedata',dataLoaded);map.off('rotate',glint);
    if (map.getLayer(FACADE_ID)) map.removeLayer(FACADE_ID);
    if (map.getSource(SOURCE) && map.removeSource) map.removeSource(SOURCE);
  }};
}
