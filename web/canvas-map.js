// A 2D renderer for devices that cannot create a WebGL 2 context.
// It requests the same OpenFreeMap tiles and domestic lane data as the GL map.
import {INITIAL_VIEW, normalizeRoadStyleWidths} from './map.js?v=stable4';
import {preparePaint} from './road-paint.js?v=stable4';
import {roadProfile} from './field-roads.js?v=lanes3';
import {osmWayId, loadIndex} from './osm-lanes.js?v=lanes3';
import {labelOf,categoryOf} from './places.js?v=map-0102c';
import {stepToward} from './field-view.js?v=stable4';

export async function loadCanvas() {
  const base='https://cdn.jsdelivr.net/npm/ol@10.6.1/';
  const css=document.createElement('link');
  css.rel='stylesheet';
  css.href=base+'ol.css';
  document.head.append(css);
  const script=document.createElement('script');
  script.src=base+'dist/ol.js';
  await new Promise((resolve,reject)=>{
    script.onload=resolve;
    script.onerror=reject;
    document.head.append(script);
  });
  const response=await fetch('https://tiles.openfreemap.org/planet');
  if (!response.ok) throw Error('Tile index unavailable');
  return {ol:window.ol,tiles:await response.json()};
}

export function canvasStyle(ol,feature,resolution,widths,record,fit) {
  const {Style,Fill,Stroke,Text}=ol.style;
  const p=feature.getProperties(),g=feature.getGeometry();
  const z=Math.log2(78271.51696/resolution);
  const fill=color=>new Fill({color});
  const line=(color,width)=>new Stroke({color,width,lineJoin:'round'});
  const area=(color,zIndex)=>new Style({fill:fill(color),zIndex});
  const road=(color,width,zIndex)=>new Style({stroke:line(color,width),zIndex});
  const name=labelOf(p);
  const label=(color,size,along=false)=>new Style({zIndex:12,text:new Text({
    text:String(name),font:'600 '+size+'px sans-serif',padding:[5,6,5,6],
    placement:along?'line':'point',fill:fill(color),stroke:line(along && z>=16?'#465567':'#ffffff',3),
  })});
  switch(p.layer) {
    case 'landcover': return area('#c2dfc4',0);
    case 'landuse': if (['park','grass','forest','wood','cemetery'].includes(p.class)) return area('#c2e5c7',1);return;
    case 'water': return area('#89cbea',2);
    case 'place': if (name) return label('#254566',15);return;
    case 'poi': {
      if (!name || z<14) return;
      const color={병원:'#bb3655',약국:'#bb3655',카페:'#9e5216',음식점:'#ac4817','버스 정류장':'#1553ac'};
      return label(color[categoryOf(p)]||'#334d66',z<16?11:13);
    }
    case 'transportation_name': if (name && z>=14) return label(z>=16?'#ffffff':'#364457',12,true);return;
    case 'building': {
      if (z<13) return;
      const height=+p.render_height||6;
      const roof=height>50?'#aec5d6':height>22?'#c8d7e2':height>9?'#dbdfe2':'#e9e6e0';
      const layers=[new Style({fill:fill(roof),stroke:line('#a0aeb7',.85),zIndex:4})];
      if (z>=15) {
        const shadow=g.clone();
        shadow.translate(1.1,-1.7);
        layers.push(new Style({geometry:shadow,fill:fill('#bac6ce'),zIndex:3}));
      }
      if (name && z>=17) layers.push(label('#344b63',12));
      return layers;
    }
    case 'transportation': break;
    default: return;
  }
  if (!g.getType().endsWith('LineString')) return;
  const profile=roadProfile(record?{...p,lanes:record.total}:p);
  if (!profile) return;
  const major=['motorway','trunk','primary','secondary','tertiary'].includes(p.class);
  const scale=widths.road/2;
  const overview=Math.max(1,(major?10:4)*2**((z-14)/2))*scale;
  const t=Math.max(0,Math.min(1,z-15));
  if(!t)return [road(major?'#e1b975':'#c9d1d4',overview+1.5,5),road(major?'#ffe098':'#fff',overview,6)];
  const pixels=1/(Math.cos(35*Math.PI/180)*resolution);
  const w=overview*(1-t)+(fit?.width??profile.asphalt*scale)*pixels*t;
  const grey=major?[89,104,120]:[130,144,157];
  const start=major?[255,224,152]:[255,255,255];
  const color=grey.map((c,i)=>Math.round(start[i]+(c-start[i])*t));
  return [road('#c8d1d6',w+2*profile.sidewalk*scale*pixels*t,5),road('#fafbf9',w+.48*scale*pixels*t,6),
    road(color,w,7)];
}

export function createCanvasMap({lib:{ol,tiles},container,roadStyleWidths,onReady,onFeatureSelect,onError}) {
  const {fromLonLat,toLonLat}=ol.proj;
  const target=document.getElementById(container);
  target.replaceChildren();
  target.className='canvas-map';
  const view=new ol.View({center:fromLonLat(INITIAL_VIEW.center),zoom:INITIAL_VIEW.zoom+1,minZoom:4,maxZoom:21});
  const source=new ol.source.VectorTile({
    format:new ol.format.MVT({featureClass:ol.Feature}),url:tiles.tiles[0],
    maxZoom:tiles.maxzoom,wrapX:false,transition:0,
    attributions:'<a href="https://openfreemap.org/">OpenFreeMap</a> · © OpenMapTiles · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
  });
  let widths=normalizeRoadStyleWidths(roadStyleWidths),index,loaded=false,fit=new Map();
  const record=f=>index?.get(osmWayId(f.getId()));
  const layer=new ol.layer.VectorTile({source,declutter:true,renderMode:'vector',
    style:(f,res)=>canvasStyle(ol,f,res,widths,record(f),fit.get(f.getId()))});
  const markings=new ol.source.Vector();
  const stripes=new ol.layer.Vector({source:markings,updateWhileAnimating:true,updateWhileInteracting:true,
    style:(f,res)=>{
      const z=Math.log2(78271.51696/res);
      if(z<=15)return;
      const center=f.get('kind')==='center';
      const alpha=Math.min(.94,(z-15)*(center?.82:.53));
      return new ol.style.Style({stroke:new ol.style.Stroke({
        color:center?[255,202,70,alpha]:[247,250,252,alpha],
        width:Math.max(.65,.15/(res*Math.cos(35*Math.PI/180)))*(center?widths.center:1),
        lineJoin:'round',lineCap:'butt',
      })});
    }});
  const scene=new ol.Map({target,view,layers:[layer,stripes],
    interactions:ol.interaction.defaults.defaults({pinchRotate:true,pinchZoom:true}),controls:[
    new ol.control.ScaleLine({minWidth:55}),new ol.control.Attribution({collapsible:true,collapsed:true}),
  ]});
  loadIndex().then(data=>{index=data;layer.changed();});
  const geo=new ol.format.GeoJSON();
  const data=f=>geo.writeFeatureObject(f,{featureProjection:'EPSG:3857'});
  const center=()=>{
    const [lng,lat]=toLonLat(view.getCenter());
    return {lng,lat};
  };
  source.on('tileloaderror',()=>{if (!loaded) onError('Tile unavailable');});
  scene.once('rendercomplete',()=>{loaded=true;onReady();});
  scene.on('singleclick',event=>{
    const f=scene.forEachFeatureAtPixel(event.pixel,feature=>feature,{hitTolerance:4,layerFilter:l=>l===layer});
    if (!f) return;
    const sourceLayer=f.get('layer');
    const kind=sourceLayer==='building'?'building':sourceLayer.startsWith('transportation')?'road':'place';
    if (kind==='place' && !labelOf(f.getProperties())) return;
    const point=f.getGeometry().getType()==='Point'?f.getGeometry().getCoordinates():event.coordinate;
    onFeatureSelect({kind,feature:data(f),center:toLonLat(point),lanes:record(f)?.total});
  });
  const map={
    getContainer:()=>target,getZoom:()=>view.getZoom()-1,getCenter:center,
    getBearing:()=>-view.getRotation()*180/Math.PI,
    on:(name,fn)=>{if(name==='rotate') view.on('change:rotation',fn);},
    easeTo({center,zoom,bearing,duration=220}) {
      view.cancelAnimations();
      view.animate({center:center && fromLonLat(center),zoom:zoom==null?undefined:zoom+1,
        rotation:bearing==null?undefined:-bearing*Math.PI/180,duration});
    },
    querySourceFeatures(_,opts) {
      const extent=view.calculateExtent(scene.getSize());
      ol.extent.buffer(extent,1100,extent);
      return layer.getFeaturesInExtent(extent).filter(f=>f.get('layer')===opts.sourceLayer).map(data);
    },
  };
  const paint=preparePaint(()=>{
    if(map.getZoom()<14.5)return;
    return {center:center(),container:target,zoom:map.getZoom(),features:map.querySourceFeatures(null,{sourceLayer:'transportation'}),scale:widths.road/2};
  },result=>{
    fit=result.fit;
    markings.clear(true);
    markings.addFeatures(geo.readFeatures(result.data,{featureProjection:'EPSG:3857'}));
    layer.changed();
  });
  source.on('tileloadend',paint.queue);
  scene.on('moveend',paint.queue);
  scene.once('rendercomplete',paint.queue);
  function marker(element) {
    const overlay=new ol.Overlay({element,positioning:'center-center',stopEvent:false});
    return {setLngLat(point){overlay.setPosition(fromLonLat(point));return this;},
      addTo(){if (!overlay.getMap()) scene.addOverlay(overlay);return this;},remove(){scene.removeOverlay(overlay);}};
  }
  const field={
    resetBearing:()=>map.easeTo({bearing:0}),turn:delta=>map.easeTo({bearing:map.getBearing()+delta}),
    walk:metres=>map.easeTo({center:stepToward(center(),map.getBearing(),metres)}),
  };
  return {map,field,marker,clearFeatureSelection(){},is3DEnabled:()=>false,
    getRoadStyleWidths:()=>widths,setRoadStyleWidths(next){widths=normalizeRoadStyleWidths({...widths,...next});paint.queue();layer.changed();stripes.changed();return widths;},
    reset:()=>map.easeTo({...INITIAL_VIEW,bearing:0}),
    zoomIn:()=>map.easeTo({zoom:map.getZoom()+1}),zoomOut:()=>map.easeTo({zoom:map.getZoom()-1})};
}
