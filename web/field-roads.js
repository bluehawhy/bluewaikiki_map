// Street cross-section adapted from the approach in LastTransfer's city-tiles:
// sidewalks below a continuous asphalt surface, then paint. All dimensions
// below are approximate metres, not per-zoom pixel multipliers of the 2D map.
export const STREET = Object.freeze({sidewalk:'bw-street-sidewalk',curb:'bw-street-curb',
  asphalt:'bw-street-asphalt',edge:'bw-street-edge',center:'bw-street-center'});
const cls=['get','class'];
const MAJOR=['motorway','trunk','primary','secondary','tertiary'];
const STREET_CLASSES=[...MAJOR,'minor','residential','service','living_street'];
const inClasses=values=>['in',cls,['literal',values]];
const oneway=['any',['!=',['to-number',['get','oneway'],0],0],['in',['to-string',['get','oneway']],['literal',['yes','true']]]];
const ramp=['any',['==',['to-number',['get','ramp'],0],1],['in',['to-string',['get','subclass']],['literal',['motorway_link','trunk_link','primary_link','secondary_link','tertiary_link']]]];
const reported=['to-number',['coalesce',['feature-state','bwLanes'],['get','lanes'],0],0];
const recordedForward=['to-number',['feature-state','bwForward'],0];
const major=inClasses(MAJOR);
export const PLAN_COLORS={
  [STREET.sidewalk]:'#c8d1d6',[STREET.curb]:'#fafbf9',
  [STREET.asphalt]:['case',major,'#596878','#82909d'],
};
const lanes=['case', ['>', reported,0],['max',1,['min',16,['round',reported]]],ramp,1,
  inClasses(['motorway','trunk','primary']),['case',oneway,3,6],
  inClasses(['secondary','tertiary']),['case',oneway,2,4],
  ['case',oneway,1,2]];
const laneWidth=['case',major,3.60,inClasses(['service']),2.65,3.10];
const edgeSpace=['case',major,1.40,.60];
const roadWidth=['+', ['*',lanes,laneWidth],['*',2,edgeSpace]];
const sidewalkExtra=['case',ramp,0,inClasses(['motorway']),.55,major,3.1,inClasses(['service']),.65,1.55];
const roadFilter=['all',['has','class'],inClasses(STREET_CLASSES),
  ['!=',['to-string',['get','brunnel']],'tunnel']];
const pxPerMetre16 = 512 * 2**16 / (40075016.6856 * Math.cos(35*Math.PI/180));
export const METRIC_ZOOM = Object.freeze({start:16,end:22});
export const metricStroke = metres=>['interpolate',['exponential',2],['zoom'],
  METRIC_ZOOM.start,['*',pxPerMetre16,metres],METRIC_ZOOM.end,['*',pxPerMetre16*64,metres]];
export const FLAT_STREET_LAYERS=[
  'major-roads','major-roads-border','local-roads','local-roads-border',
  'road-lane-center-two-way','road-lane-two-way-plus-1','road-lane-two-way-minus-1',
  'road-lane-two-way-plus-2','road-lane-two-way-minus-2','road-lane-one-way-four-lanes',
  'road-lane-one-way-six-lanes-plus','road-lane-one-way-six-lanes-minus',
];
const divisions=Array.from({length:15},(_,k)=>k+1);
const dashId=n=>'bw-street-divider-'+n;
const ids=[...Object.values(STREET),...divisions.map(dashId)];

export const PLAN_ZOOM = 15;
export const MARKS='bw-road-paint';
export const FIRST_MARK='bw-mark-edge';

// A single mark layer set remains visible through the entire plan/street
// transition. Only thickness and opacity depend on fractional camera zoom.
export function markDesign(centerScale) {
  return ['edge','center','divider'].map(kind=>{
    const center=kind==='center',k=center?centerScale:1;
    return {id:'bw-mark-'+kind,source:MARKS,type:'line',minzoom:PLAN_ZOOM,
      filter:['==',['get','kind'],kind],
      layout:{'line-join':'round','line-cap':'butt'},
      paint:{'line-color':center?'#ffca46':'#f7fafc',
        'line-opacity':['interpolate',['linear'],['zoom'],15,0,16,center?.82:.52,17.5,center?1:.92],
        'line-width':['interpolate',['exponential',2],['zoom'],15,.32*k,
          16,(center?.86:.52)*k,17,(center?1.03:.72)*k,18,(center?1.18:.87)*k,
          19,(center?1.55:1.25)*k,20,(center?2.95:2.5)*k]}};
  });
}
export const PLAN_IDS = ids.map(id=>id.replace('bw-street-', 'bw-plan-'));

export function streetDesign({plan=false, roadScale=1, centerScale=1, prepared=false}={}) {
  // Both renderers share the same lane positions. In plan view keep
  // paint legible on small screens even when 15 cm is under one pixel.
  const span = metres => metricStroke(roadScale === 1 ? metres : ['*', roadScale, metres]);
  const stroke = (metres, min, scale=1) => {
    const stops = metricStroke(metres);
    if (!plan) return stops;
    return ['interpolate',['linear'],['zoom'],16, min*scale,17,1.25*min*scale,
      18,1.5*min*scale,19,2*min*scale,20,3*min*scale];
  };
  const line=(id,paint,condition,round=false)=>({
    id:plan?id.replace('bw-street-', 'bw-plan-'):id,
    type:'line',source:'openmaptiles','source-layer':'transportation',
    filter:condition?['all',roadFilter,condition]:roadFilter,minzoom:plan?PLAN_ZOOM:16.5,
    layout:{visibility:plan?'visible':'none','line-cap':round?'round':'butt','line-join':'round'},paint,
  });
  const pavement=prepared?['coalesce',['feature-state','bwFit'],['*',roadScale,roadWidth]]:roadWidth;
  const metres=value=>['interpolate',['exponential',2],['zoom'],
    15,['*',pxPerMetre16/2,value],22,['*',pxPerMetre16*64,value]];
  const width=(extra,col)=>({
    'line-width':prepared?metres(['+',pavement,['*',roadScale,extra]]):span(['+',pavement,extra]),
    'line-color':col,
    ...(plan && prepared?{'line-opacity':['interpolate',['linear'],['zoom'],15,0,15.9,1]}:{}),
  });
  const centerIndex=['case',['all',['>',recordedForward,0],['<',recordedForward,lanes]],['-',lanes,recordedForward],['ceil',['/',lanes,2]]];
  const centerWidth=['match',cls,'motorway',.22,'trunk',.20,.18];
  const painted = plan ? ['any',major,['>=',reported,2]] : major;
  const markings = ['all',['!',ramp],['!',oneway]];
  const surfaces=[
    line(STREET.sidewalk,width(['*',2,sidewalkExtra],plan?PLAN_COLORS[STREET.sidewalk]:'#acada5'),null,true),
    line(STREET.curb,width(.48,plan?PLAN_COLORS[STREET.curb]:'#d0d0c4'),null,true),
    line(STREET.asphalt,width(0,plan?PLAN_COLORS[STREET.asphalt]:
      ['match',cls,'service','#585e61','minor','#4a5055','residential','#4c5359','#343b43']),null,true),
  ];
  if(prepared)return surfaces;
  return [...surfaces,
    line(STREET.edge,{'line-width':stroke(.16,.55),'line-color':'#f6f7f4',
      'line-gap-width':span(['-',roadWidth,.76]),'line-opacity':.90},['all',major,['!',ramp]]),
    line(STREET.center,{'line-width':stroke(centerWidth,1.2,centerScale),'line-color':'#ffcb48',
      'line-offset':span(['*',['-',centerIndex,['/',lanes,2]],laneWidth]),
      'line-opacity':['case',['all',painted,['>=',lanes,2]],1,0]},plan?markings:['all',major,['!',oneway]]),
    ...divisions.map(i=>line(dashId(i),{
      'line-width':stroke(.15,.78),'line-color':'#fcfcf8',
      'line-offset':span(['*',['-',i,['/',lanes,2]],laneWidth]),
      'line-dasharray':plan?[6,5]:[24,37],
      'line-opacity':['case',['all',painted,['>',lanes,i],['any',oneway,['!=',i,centerIndex]]],.94,0],
    },plan?null:major)),
  ];
}

// JS equivalent for street furniture. Kept here next to the paint equations.
export function roadProfile(props={}) {
  const type=props.class;
  if (!STREET_CLASSES.includes(type) || props.brunnel==='tunnel') return null;
  const multi=MAJOR.includes(type);
  const one=Number(props.oneway||0)!==0 && Number.isFinite(Number(props.oneway)) || /^(yes|true)$/.test(props.oneway);
  const link=Number(props.ramp)===1 || /^(motorway|trunk|primary|secondary|tertiary)_link$/.test(props.subclass);
  const measured=Number(props.lanes);
  const count=measured>0?Math.max(1,Math.min(16,Math.round(measured))):link?1:
    ['motorway','trunk','primary'].includes(type)?(one?3:6):multi?(one?2:4):(one?1:2);
  return {lanes:count,asphalt:props.bwWidth??count*(multi?3.60:type==='service'?2.65:3.10)+(multi?2.80:1.20),
    sidewalk:link?0:type==='motorway'?.55:multi?3.1:type==='service'?.65:1.55};
}

export function showFieldRoads(map,active) {
  if (active && !map.getLayer(STREET.asphalt)) {
    if (!map.getStyle || !map.getSource('openmaptiles')) return false;
    const before=map.getLayer('road-lane-center-two-way')?'road-lane-center-two-way':undefined;
    const prepared=!!map.getSource(MARKS) && !!map.getLayer(FIRST_MARK);
    for(const layer of streetDesign({prepared})) if (!map.getLayer(layer.id)) {
      if(prepared)layer.paint['line-width']=map.getPaintProperty(layer.id.replace('bw-street-','bw-plan-'),'line-width');
      map.addLayer(layer,before);
    }
  }
  for(const id of ids) if(map.getLayer(id)) map.setLayoutProperty(id,'visibility',active?'visible':'none');
  return active && !!map.getLayer(STREET.asphalt);
}
