// Keep center / divider strokes from the map's original one-way and road-class
// filters. Road shoulders follow the very same width expression as asphalt.
export const FIELD_EDGES='bw-field-road-edges';
const ROAD='major-roads';
export const shoulderGap = width =>
  Array.isArray(width) && width[0]==='interpolate'
    ? width.map((v,i)=>i>=4 && i%2===0 ? ['*',v,.79] : v)
    : typeof width==='number' ? width*.79 : 4;

export function showFieldRoadEdges(map, active) {
  if (active && !map.getLayer(FIELD_EDGES)) {
    const road=map.getStyle?.().layers?.find(l=>l.id===ROAD);
    if (!road || !map.getSource(road.source)) return;
    map.addLayer({id:FIELD_EDGES,type:'line',source:road.source,'source-layer':road['source-layer'],
      filter:road.filter,minzoom:16.5,layout:{visibility:'none','line-cap':'butt','line-join':'round'},
      paint:{'line-gap-width':shoulderGap(map.getPaintProperty(ROAD,'line-width')),
        'line-width':['interpolate',['linear'],['zoom'],16.5,.65,18,1.25,20,1.75],
        'line-color':'#ebe9de','line-opacity':.84},
    },map.getLayer('road-lane-center-two-way')?'road-lane-center-two-way':undefined);
  }
  if (map.getLayer(FIELD_EDGES)) map.setLayoutProperty(FIELD_EDGES,'visibility',active?'visible':'none');
}
