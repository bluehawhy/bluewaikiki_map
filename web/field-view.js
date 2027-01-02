import {extrusionLevels,visibleBuilding} from './building-height.js?v=level1';
import {attachCutaway,BLOCKS,GLASS} from './road-visibility.js?v=lanes3';
// Shared low-angle map view. Uses the existing vector tiles; no street photos
// or geolocation permission, and no requests to a new tile provider.
import {attachStreetLayer} from './street-layer.js?v=stable4';
import {createDriveCamera, OVERVIEW_ZOOM, STREET_ZOOM} from './drive-camera.js?v=level1';
import {attachSurfaceLight} from './field-light.js?v=blocks2';
import {attachCurbReflections} from './field-curb-reflection.js?v=lanes3';
import {attachFacades} from './field-facades.js?v=lanes3';
import {FLAT_STREET_LAYERS, PLAN_IDS, PLAN_ZOOM, PLAN_COLORS, FIRST_MARK, STREET, showFieldRoads} from './field-roads.js?v=lanes3';
import {attachStreetscape, streetCamera} from './field-streetscape.js?v=lanes3';

import {attachOsmLanes, enrichedRoads} from './osm-lanes.js?v=lanes3';

export const FIELD = Object.freeze({enterZoom: OVERVIEW_ZOOM, exitZoom: 16.7, streetZoom: STREET_ZOOM, stepMetres: 35});
export const FIELD_BUILDINGS = 'bw-field-buildings';
const flatLayers = [...PLAN_IDS, 'building-shade','building-labels','poi-labels','buildings', 'road-labels', 'road-number-labels',
  'bluewaikiki-3d-buildings', 'bluewaikiki-3d-buildings-with-data'];
const SKY = {
  'sky-color': '#64a8e6', 'sky-horizon-blend': .72,
  'horizon-color': '#fff0d8', 'horizon-fog-blend': 0, 'atmosphere-blend': .12,
};
const LIGHT = {anchor: 'map', color: '#fff2db', intensity: .55, position: [1.6, 105, 60]};
const GROUND = [
  ['paper', 'background-color', '#c5c8c4'],
  ['natural-landcover', 'fill-color', '#8eb18c'], ['parks', 'fill-color', '#80ab83'],
  ['water', 'fill-color', '#478caa'],
];
const DARK_SKY = {...SKY,'sky-color':'#080e20','horizon-color':'#33405a','sky-horizon-blend':.54,'horizon-fog-blend':.17,'fog-color':'#25314a','fog-ground-blend':.30};
const DARK_LIGHT = {anchor:'map',color:'#adc8ff',intensity:.40,position:[1.6,105,60]};
const NIGHT_GROUND = ['#151e2c','#172e2c','#203632','#152e46'];
const DAY_BUILDING = ['interpolate',['linear'],['to-number',['get','render_height'],6],0,'#bdb9b2',10,'#d2c7b6',25,'#bfced1',54,'#aebfc6',110,'#c7cdd2'];
const NIGHT_BUILDING = ['interpolate',['linear'],['to-number',['get','render_height'],6],0,'#253047',10,'#29374c',25,'#202e48',54,'#24344e',110,'#384561'];
const STREET_MATERIALS = [[STREET.asphalt,['match',['get','class'],'service','#585e61','minor','#4a5055','residential','#4c5359','#343b43'],'#151b26'],
  [STREET.sidewalk,'#acada5','#384354'],[STREET.curb,'#d0d0c4','#68758a']];
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
const num = (key, fallback) => ['to-number', ['get', key], fallback];

function addBuildings(map) {
  if (!map.getSource('openmaptiles') || map.getLayer(FIELD_BUILDINGS)) return;
  const local=map.getSource(BLOCKS) && map.setFilter;
  const source=local?{source:BLOCKS}:{source:'openmaptiles','source-layer':'building'};
  const before=map.getLayer('major-place-labels')?'major-place-labels':undefined;
  map.addLayer({
    id: FIELD_BUILDINGS, type: 'fill-extrusion', ...source,
    minzoom: 15, layout: {visibility: 'none'},
    filter: visibleBuilding,
    paint: {
      'fill-extrusion-color': ['interpolate',['linear'],num('render_height',6),0,'#bdb9b2',
        10,'#d2c7b6',25,'#bfced1',54,'#aebfc6',110,'#c7cdd2'],
      ...extrusionLevels,
      'fill-extrusion-opacity': 1,
      'fill-extrusion-vertical-gradient': true,
    },
  },before);
  if (local) map.addLayer({
    id:GLASS,type:'fill-extrusion',source:BLOCKS,minzoom:15,
    layout:{visibility:'none'},filter:['==',['id'],-1],
    paint:{...extrusionLevels,'fill-extrusion-color':'#87a7ba',
      'fill-extrusion-opacity':.19,'fill-extrusion-vertical-gradient':true},
  },before);
}

// Spherical move, so the same control works at any latitude.
export function stepToward({lng, lat}, bearing, metres = FIELD.stepMetres) {
  const rad = Math.PI / 180;
  const a = lat * rad, b = bearing * rad, d = metres / 6371008.8;
  const phi = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b));
  const lambda = lng * rad + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a),
    Math.cos(d) - Math.sin(a) * Math.sin(phi));
  return [((lambda / rad + 540) % 360) - 180, phi / rad];
}

export function attachFieldView(map, {overviewCamera, onChange = () => {}, onLight = () => {}} = {}) {
  const drive = overviewCamera ?? createDriveCamera(map);
  let ready = false, active = false, view, appearance, reflections = true, neon = false;
  const cutaway=attachCutaway(map);
  const curb=attachCurbReflections(map,STREET.edge);
  const facades=attachFacades(map,{onWindows: data=>curb.update(data.features)});
  const streetscape = attachStreetscape(map);
  const city = attachStreetLayer(map);
  const laneIndex = attachOsmLanes(map);
  const light = attachSurfaceLight(map, {onAvailability: enabled => onLight(enabled,active),sourceLayers:['water',STREET.asphalt],beforeLane:FIRST_MARK});
  function renderTimeOfDay() {
    if (!active) return;
    for (const [i,[id,property,day]] of GROUND.entries()) if(map.getLayer(id))
      map.setPaintProperty(id,property,neon?NIGHT_GROUND[i]:day);
    if(map.getLayer(GLASS)) map.setPaintProperty(GLASS,'fill-extrusion-color',neon?'#394b66':'#87a7ba');
    if(map.getLayer(FIELD_BUILDINGS)) map.setPaintProperty(FIELD_BUILDINGS,'fill-extrusion-color',neon?NIGHT_BUILDING:DAY_BUILDING);
    for(const [id,day,night] of STREET_MATERIALS) if(map.getLayer(id)) {
      const color=['interpolate',['linear'],['zoom'],FIELD.enterZoom,PLAN_COLORS[id],18.4,day];
      map.setPaintProperty(id,'line-color',neon?night:color);
    }
    try { map.setSky?.(neon?DARK_SKY:SKY); map.setLight?.(neon?DARK_LIGHT:LIGHT); } catch (error) {
      console.warn('Field view atmosphere unavailable:', error);
    }
    light.setNeon(neon); facades.setNeon(neon);
    city.lighting(neon,reflections);
    facades.setActive(neon);
    curb.setEnabled(neon && reflections);
  }
  function applyStyle() {
    if (!active) return;
    cutaway.setActive(true);
    addBuildings(map);
    if(map.getLayer(GLASS)) map.setLayoutProperty(GLASS,'visibility','visible');
    const streets = showFieldRoads(map,true);
    const visibility = new Map();
    for (const id of streets ? [...flatLayers,...FLAT_STREET_LAYERS] : flatLayers) {
      if (!map.getLayer(id)) continue;
      visibility.set(id, map.getLayoutProperty(id, 'visibility') || 'visible');
      map.setLayoutProperty(id, 'visibility', 'none');
    }
    const paint = [];
    for (const [id, property] of GROUND) {
      if (!map.getLayer(id)) continue;
      paint.push([id, property, map.getPaintProperty(id, property)]);
    }
    appearance = {visibility, paint, sky: map.getSky?.(), light: map.getLight?.()};
    if (map.getLayer(FIELD_BUILDINGS)) map.setLayoutProperty(FIELD_BUILDINGS, 'visibility', 'visible');
    renderTimeOfDay();
    light.setActive(reflections);
    laneIndex.setActive(streets);
    streetscape.setActive(streets);
    city.setActive(streets);
    facades.setReflections(reflections);
  }
  function restoreStyle() {
    city.setActive(false);
    cutaway.setActive(false);
    if(map.getLayer(GLASS)) map.setLayoutProperty(GLASS,'visibility','none');
    light.setActive(false);
    curb.setEnabled(false);
    showFieldRoads(map,false);
    laneIndex.setActive(map.getZoom() >= PLAN_ZOOM-.5);
    streetscape.setActive(false);
    facades.setActive(false);
    if (map.getLayer(FIELD_BUILDINGS)) map.setLayoutProperty(FIELD_BUILDINGS, 'visibility', 'none');
    for (const [id, visibility] of appearance?.visibility || []) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
    }
    if (appearance) {
      for (const [id, property, value] of appearance.paint) {
        if (map.getLayer(id)) map.setPaintProperty(id, property, value);
      }
      try {
        map.setSky?.(appearance.sky ?? undefined);
        if (appearance.light) map.setLight?.(appearance.light);
      } catch (error) { console.warn('Map atmosphere restore unavailable:', error); }
    }
    appearance = undefined;
  }
  function enter({align=true}={}) {
    if (!ready || active) return false;
    const zoom = map.getZoom();
    // The map owns touch rotation. Standalone viewers restore their old policy.
    if (!overviewCamera && map.touchZoomRotate?.isEnabled?.()) map.touchZoomRotate.enableRotation();
    view = {bearing: map.getBearing(), zoom, align, aligned: false, approaching: align && zoom < FIELD.enterZoom};
    // Find the road before changing the pitch (the flat view has more nearby tiles).
    // A zoom-triggered entry never moves away from the spot the user selected.
    const street=align && map.querySourceFeatures && map.getSource('openmaptiles')
      ? streetCamera(enrichedRoads(map),map.getCenter(), view.bearing, 145, drive.lookAhead(map.getCenter().lat)) : undefined;
    view.aligned=!!street;
    view.dragRotate=map.dragRotate?.isEnabled?.();
    map.dragRotate?.enable();
    active = true;
    applyStyle();
    onChange(true);
    // Crossing the detail threshold in 3D only swaps layers. Keep the
    // current zoom, center and bearing even during a continuous pinch.
    if (align || !drive.isActive()) {
      drive.enter({
        zoom: align ? FIELD.streetZoom : zoom,
        bearing: street?.bearing ?? view.bearing,
        ...(street && {center: street.center}),
        duration: reducedMotion() ? 0 : 540,
      });
    }
    return true;
  }
  function exit({manual = true, camera = true} = {}) {
    if (!active) return false;
    active = false;
    restoreStyle();
    const flat = camera && (manual || !overviewCamera);
    if (flat) drive.exit();
    onChange(false, {flat});
    if (!overviewCamera) map.touchZoomRotate?.disableRotation();
    if (view.dragRotate===false) map.dragRotate?.disable();
    if (flat) map.easeTo({pitch: 0, bearing: overviewCamera ? 0 : view.bearing,
      ...(manual && view.align && {zoom: view.zoom}), duration: reducedMotion() ? 0 : 420});
    return true;
  }
  function syncDetail() {
    const zoom = map.getZoom();
    if (zoom <= FIELD.exitZoom) {
      if (active) exit({manual: false});
    } else if (ready && drive.isActive() && !active && zoom >= FIELD.enterZoom) enter({align:false});
  }
  // With a continuous overview camera, no transition animation is needed
  // to swap the street detail layers. Never start an ease during a gesture.
  function onZoom() {
    if (!overviewCamera?.isActive()) return;
    if (active && view.approaching) {
      if (map.getZoom() < FIELD.enterZoom) return;
      view.approaching = false;
    }
    syncDetail();
  }
  function finishZoom() {
    syncDetail();
    if (ready && !active) laneIndex.setActive(map.getZoom() >= PLAN_ZOOM-.5);
    // Align once at the end of the approach, never fight a pan or a turn.
    if (active && view.align && !view.aligned && map.getZoom() >= FIELD.streetZoom-.01) {
      view.aligned = true;
      streetscape.lookDownRoad({}, drive.lookAhead(map.getCenter().lat));
    }
  }
  const onLoad = () => {ready = true; finishZoom();};
  map.on('load', onLoad);
  map.on('style.load', applyStyle);
  map.on('zoom', onZoom);
  map.on('zoomend', finishZoom);
  return {
    enter, exit, isActive: () => active,
    isNight: () => neon,
    toggleNight() {neon=!neon;renderTimeOfDay();return neon;},
    followRoad() {
      view.aligned = true;
      return streetscape.lookDownRoad({
        pitch: drive.pitchAt(FIELD.streetZoom), zoom: FIELD.streetZoom,
      }, drive.lookAhead(map.getCenter().lat));
    },
    toggleLight() {reflections = !reflections; city.lighting(neon,reflections); facades.setReflections(reflections); curb.setEnabled(active && neon && reflections); return light.setActive(active && reflections);},
    isLightActive: light.isActive,
    turn(delta) {
      if (active || overviewCamera) map.easeTo({bearing: map.getBearing() + delta, duration: reducedMotion() ? 0 : 220});
    },
    resetBearing() {
      if (active || overviewCamera) map.easeTo({bearing:0,duration:reducedMotion()?0:220});
    },
    walk(metres) {
      if (active || overviewCamera) map.easeTo({center: stepToward(map.getCenter(), map.getBearing(), metres),
        duration: reducedMotion() ? 0 : 420});
    },
    destroy() {
      exit({camera:false});
      if (!overviewCamera) drive.exit();
      map.off('zoom', onZoom);
      map.off('load', onLoad); map.off('style.load', applyStyle); map.off('zoomend', finishZoom);
      cutaway.destroy(); city.destroy(); light.destroy(); curb.destroy(); facades.destroy(); streetscape.destroy(); laneIndex.destroy();
    },
  };
}
