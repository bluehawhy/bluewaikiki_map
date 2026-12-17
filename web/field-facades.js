// Window geometry is illustrative: real footprints, synthetic window placement.
// Render thin outward strips as ordinary extrusions so the building depth buffer
// hides windows on the far wall. No canvas over the map or new remote assets.
export const FACADE_ID = 'bw-field-window-glass';
const SOURCE = 'bw-field-facades';
const METRES = 111195;
const EMPTY = {type:'FeatureCollection',features:[]};
const normalized = angle => ((angle % 360) + 360) % 360;
const keyAt = p => p.slice(0,2).map(x => Math.round(x * 1e7)).join(':');
const mix = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const bounded = (val,fallback) => val != null && Number.isFinite(Number(val)) ? Number(val) : fallback;

export function facadeWindows(buildings, origin, {limit = 2400, radius = 330} = {}) {
  const xScale = METRES * Math.cos(origin.lat * Math.PI/180);
  const distance = p => Math.hypot((p[0]-origin.lng)*xScale,(p[1]-origin.lat)*METRES);
  const edges = new Map();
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
      for (let i=0;i<rim.length-1;i++) {
        const a=rim[i], b=rim[i+1], mid=mix(a,b,.5), d=distance(mid);
        const dx=(b[0]-a[0])*xScale, dy=(b[1]-a[1])*METRES, len=Math.hypot(dx,dy);
        if (d>radius || len<3.8 || len>160) continue;
        const key=[keyAt(a),keyAt(b)].sort().join('/');
        if (edges.has(key)) continue;
        const nx=Math.sign(area)*dy/len, ny=-Math.sign(area)*dx/len;
        edges.set(key,{a,b,len,nx,ny,low,high,d});
      }
    }
  }
  const features=[];
  for (const {a,b,len,nx,ny,low,high,d} of [...edges.values()].sort((a,b)=>a.d-b.d)) {
    const count=Math.min(22,Math.floor(len/(d<160?3.7:5.1)));
    const width=Math.min(2.75,len/Math.max(1,count)*.66);
    const aspect=normalized(Math.atan2(nx,ny)*180/Math.PI);
    const outward=(p,ds)=>[p[0]+nx*ds/xScale,p[1]+ny*ds/METRES];
    for (let floor=low+1.45; floor+1.1<high-.3 && floor<low+70; floor+=3.15) {
      for (let j=0;j<count;j++) {
        const c=(j+.5)/count, p=mix(a,b,c-width/(2*len)), q=mix(a,b,c+width/(2*len));
        const quad=[outward(p,.08),outward(q,.08),outward(q,.25),outward(p,.25)];
        const geometry={type:'Polygon',coordinates:[[...quad,quad[0]]]};
        const top=Math.min(high-.25,floor+1.58), split=top-(top-floor)*.29;
        const tint=(j+Math.round(len+floor*2))%5;
        features.push({type:'Feature',geometry,properties:{floor,top:split,aspect,tint,band:false}});
        if (features.length>=limit) return {...EMPTY,features};
        features.push({type:'Feature',geometry,properties:{floor:split,top,aspect,tint,band:true}});
        if (features.length>=limit) return {...EMPTY,features};
      }
    }
  }
  return {...EMPTY,features};
}

export function glassPaint(bearing, shiny) {
  const d=['abs',['-',['get','aspect'],normalized(bearing+180)]];
  const angle=['min',d,['-',360,d]];
  return ['case', ['!', shiny], '#345064',
    ['get','band'],
    ['interpolate',['linear'],angle,0,'#fbf1d8',24,'#e8f7ff',58,'#91b9d6',84,'#5886a6',180,'#415d72'],
    ['interpolate',['linear'],angle,0,'#d9f0ff',19,'#b4dcf2',
      51,['match',['get','tint'],0,'#eef9fd',1,'#bfdff5','#72a7ca'],
      76,'#325674',180,'#375669']];
}

export function attachFacades(map) {
  let active=false, shiny=true, timer, last='', paintedBearing;
  function refresh() {
    timer=undefined;
    if (!active || map.isMoving?.() || !map.getLayer(FACADE_ID)) return;
    const source=map.getSource(SOURCE);
    const center=map.getCenter();
    // The center of a pitched map is not the eye: cover the visible foreground
    // and nearby horizon, while capping geometry for phone GPUs.
    const data=facadeWindows(map.querySourceFeatures('openmaptiles',{sourceLayer:'building'}),center);
    const stamp=JSON.stringify(data);
    if (stamp!==last) {source.setData(data);last=stamp;}
  }
  function glint() {
    const bearing=Math.round(map.getBearing()/3)*3;
    if (active && shiny && paintedBearing!==bearing && map.getLayer(FACADE_ID)) {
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
      return;
    }
    if (!map.getSource(SOURCE)) {
      last='';
      map.addSource(SOURCE,{type:'geojson',data:EMPTY,tolerance:0,maxzoom:20});
    }
    if (!map.getLayer(FACADE_ID)) {
      map.addLayer({id:FACADE_ID,source:SOURCE,type:'fill-extrusion',minzoom:16.7,
        layout:{visibility:'none'},paint:{
          'fill-extrusion-color':glassPaint(map.getBearing(),shiny),
          'fill-extrusion-color-transition':{duration:80,delay:0},
          'fill-extrusion-base':['get','floor'],'fill-extrusion-height':['get','top'],
          'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':false,
        }},map.getLayer('major-place-labels')?'major-place-labels':undefined);
    }
    map.setLayoutProperty(FACADE_ID,'visibility','visible');queue();
  }
  map.on('moveend',queue);map.on('sourcedata',dataLoaded);map.on('rotate',glint);
  return {setActive,setReflections(value) {
    shiny=value;
    if (map.getLayer(FACADE_ID)) map.setPaintProperty(FACADE_ID,'fill-extrusion-color',glassPaint(map.getBearing(),shiny));
  },destroy() {
    setActive(false);map.off('moveend',queue);map.off('sourcedata',dataLoaded);map.off('rotate',glint);
    if (map.getLayer(FACADE_ID)) map.removeLayer(FACADE_ID);
    if (map.getSource(SOURCE) && map.removeSource) map.removeSource(SOURCE);
  }};
}
