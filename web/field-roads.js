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

export function streetDesign() {
  const line=(id,paint,condition,round=false)=>({
    id,type:'line',source:'openmaptiles','source-layer':'transportation',
    filter:condition?['all',roadFilter,condition]:roadFilter,minzoom:16.5,
    layout:{visibility:'none','line-cap':round?'round':'butt','line-join':'round'},paint,
  });
  const width=(amt,col)=>({'line-width':metricStroke(amt),'line-color':col});
  const centerIndex=['case',['all',['>',recordedForward,0],['<',recordedForward,lanes]],['-',lanes,recordedForward],['ceil',['/',lanes,2]]];
  const centerWidth=['match',cls,'motorway',.22,'trunk',.20,.18];
  return [
    line(STREET.sidewalk,width(['+',roadWidth,['*',2,sidewalkExtra]],'#acada5'),null,true),
    line(STREET.curb,width(['+',roadWidth,.48],'#d0d0c4'),null,true),
    line(STREET.asphalt,width(roadWidth,['match',cls,'service','#585e61','minor','#4a5055',
      'residential','#4c5359','#343b43']),null,true),
    line(STREET.edge,{...width(.16,'#f6f3e8'),'line-gap-width':metricStroke(['-',roadWidth,.76]),'line-opacity':.90},
      ['all',major,['!',ramp]]),
    line(STREET.center,{...width(centerWidth,'#f4bf44'),'line-offset':metricStroke(['*',['-',centerIndex,['/',lanes,2]],laneWidth]),'line-opacity':['case',['>=',lanes,2],1,0]},['all',major,['!',oneway]]),
    ...divisions.map(i=>line(dashId(i),{
      ...width(.15,'#fcfcf8'),
      'line-offset':metricStroke(['*',['-',i,['/',lanes,2]],laneWidth]),
      'line-dasharray':[24,37], 'line-opacity':['case',['all',['>',lanes,i],['any',oneway,['!=',i,centerIndex]]],.94,0],
    },major)),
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
  return {lanes:count,asphalt:count*(multi?3.60:type==='service'?2.65:3.10)+(multi?2.80:1.20),
    sidewalk:link?0:type==='motorway'?.55:multi?3.1:type==='service'?.65:1.55};
}

export function showFieldRoads(map,active) {
  if (active && !map.getLayer(STREET.asphalt)) {
    if (!map.getStyle || !map.getSource('openmaptiles')) return false;
    const before=map.getLayer('road-lane-center-two-way')?'road-lane-center-two-way':undefined;
    for(const layer of streetDesign()) if (!map.getLayer(layer.id)) map.addLayer(layer,before);
  }
  for(const id of ids) if(map.getLayer(id)) map.setLayoutProperty(id,'visibility',active?'visible':'none');
  return active && !!map.getLayer(STREET.asphalt);
}
