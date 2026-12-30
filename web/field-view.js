// Shared low-angle map view. Uses the existing vector tiles; no street photos
// or geolocation permission, and no requests to a new tile provider.
import {attachStreetLayer} from './street-layer.js?v=street-1231b';
import {createDriveCamera, OVERVIEW_ZOOM, STREET_ZOOM} from './drive-camera.js?v=20261230';
import {attachSurfaceLight} from './field-light.js?v=20261219-curb';
import {attachCurbReflections} from './field-curb-reflection.js?v=20261219-curb';
import {attachFacades} from './field-facades.js?v=20261219-curb';
import {FLAT_STREET_LAYERS,STREET,showFieldRoads} from './field-roads.js?v=street-20261217f';
import {attachStreetscape, streetCamera} from './field-streetscape.js?v=street-1231b';

import {attachOsmLanes, enrichedRoads} from './osm-lanes.js?v=20261217f';

export const FIELD = Object.freeze({enterZoom: OVERVIEW_ZOOM, exitZoom: 16.7, streetZoom: STREET_ZOOM, stepMetres: 35});
export const FIELD_BUILDINGS = 'bw-field-buildings';
const flatLayers = ['buildings', 'road-labels', 'road-number-labels',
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
const base = ['max', 0, num('render_min_height', 0)];

function addBuildings(map) {
  if (!map.getSource('openmaptiles') || map.getLayer(FIELD_BUILDINGS)) return;
  map.addLayer({
    id: FIELD_BUILDINGS, type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building',
    minzoom: 15, layout: {visibility: 'none'},
    filter: ['!', ['in', ['to-string', ['get', 'hide_3d']], ['literal', ['true', '1']]]],
    paint: {
      'fill-extrusion-color': ['interpolate',['linear'],num('render_height',6),0,'#bdb9b2',
        10,'#d2c7b6',25,'#bfced1',54,'#aebfc6',110,'#c7cdd2'],
      'fill-extrusion-base': base,
      'fill-extrusion-height': ['max', ['+', base, 2], num('render_height', 6)],
      'fill-extrusion-opacity': 1,
      'fill-extrusion-vertical-gradient': true,
    },
  }, map.getLayer('major-place-labels') ? 'major-place-labels' : undefined);
}

// Spherical move, so the same control works around both Busan and Jeju.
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
  let ready = false, active = false, armed = true, view, appearance, reflections = true, neon = false;
  const curb=attachCurbReflections(map,STREET.edge);
  const facades=attachFacades(map,{onWindows: data=>curb.update(data.features)});
  const streetscape = attachStreetscape(map);
  const city = attachStreetLayer(map);
  const laneIndex = attachOsmLanes(map);
  const light = attachSurfaceLight(map, {onAvailability: enabled => onLight(enabled,active),sourceLayers:['water',STREET.asphalt],beforeLane:STREET.edge});
  function renderTimeOfDay() {
    if (!active) return;
    for (const [i,[id,property,day]] of GROUND.entries()) if(map.getLayer(id))
      map.setPaintProperty(id,property,neon?NIGHT_GROUND[i]:day);
    if(map.getLayer(FIELD_BUILDINGS)) map.setPaintProperty(FIELD_BUILDINGS,'fill-extrusion-color',neon?NIGHT_BUILDING:DAY_BUILDING);
    for(const [id,day,night] of STREET_MATERIALS) if(map.getLayer(id)) map.setPaintProperty(id,'line-color',neon?night:day);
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
    addBuildings(map);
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
    light.setActive(false);
    curb.setEnabled(false);
    showFieldRoads(map,false);
    laneIndex.setActive(false);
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
    view = {bearing: map.getBearing(), zoom, align, aligned: false, approaching: align && zoom < FIELD.enterZoom};
    // Find the road before changing the pitch (the flat view has more nearby tiles).
    // A zoom-triggered entry never moves away from the spot the user selected.
    const street=align && map.querySourceFeatures && map.getSource('openmaptiles')
      ? streetCamera(enrichedRoads(map),map.getCenter(), view.bearing, 145, drive.lookAhead(map.getCenter().lat)) : undefined;
    view.aligned=!!street;
    const touch=map.touchZoomRotate;
    view.dragRotate=map.dragRotate?.isEnabled?.();
    map.dragRotate?.enable();
    if (touch?.isEnabled?.()) touch.enableRotation();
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
    if (manual) armed = map.getZoom() <= FIELD.exitZoom;
    if (!active) return false;
    active = false;
    restoreStyle();
    const flat = camera && (manual || !overviewCamera);
    if (flat) drive.exit();
    onChange(false, {flat});
    if (view.dragRotate===false) map.dragRotate?.disable();
    // Both map entry points keep pinch zoom but disable twist outside field mode.
    map.touchZoomRotate?.disableRotation();
    if (flat) map.easeTo({pitch: 0, bearing: overviewCamera ? 0 : view.bearing,
      ...(manual && view.align && {zoom: view.zoom}), duration: reducedMotion() ? 0 : 420});
    return true;
  }
  function syncDetail() {
    const zoom = map.getZoom();
    if (zoom <= FIELD.exitZoom) {
      armed = true;
      if (active) exit({manual: false});
    } else if (ready && (armed || drive.isActive()) && !active && zoom >= FIELD.enterZoom) enter({align:false});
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
    // Align once at the end of the approach, never fight a pan or a turn.
    if (active && !view.aligned && map.getZoom() >= FIELD.streetZoom-.01) {
      view.aligned = true;
      streetscape.lookDownRoad({}, drive.lookAhead(map.getCenter().lat));
    }
  }
  const onLoad = () => {ready = true;};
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
      city.destroy(); light.destroy(); curb.destroy(); facades.destroy(); streetscape.destroy(); laneIndex.destroy();
    },
  };
}

export function mountFieldControls(map, mount, onChange, overviewCamera) {
  if (!mount) return attachFieldView(map, {onChange, overviewCamera});
  mount.innerHTML = `<button class="field-toggle" type="button" aria-pressed="false" disabled>3D 현장</button>
    <div class="field-place" hidden><strong>3D 현장</strong><span>맑은 낮 · 거리 보기</span></div>
    <div class="field-tools" hidden role="group" aria-label="현장 시점 이동">
      <button type="button" data-field="left" aria-label="왼쪽 보기" title="왼쪽 보기">↶</button>
      <button type="button" data-field="forward" aria-label="앞으로 35미터" title="앞으로 35미터">↑</button>
      <button type="button" data-field="back" aria-label="뒤로 35미터" title="뒤로 35미터">↓</button>
      <button type="button" data-field="north" aria-label="북쪽으로 정렬" title="북쪽으로 정렬">N</button>
      <button type="button" data-field="right" aria-label="오른쪽 보기" title="오른쪽 보기">↷</button>
    </div>
    <div class="field-material-tools" hidden>
      <button class="field-road-view" type="button" title="가까운 지상 도로 방향으로 정렬">도로 방향</button>
      <button class="field-night-toggle" type="button" aria-pressed="false">밤 보기</button>
      <button class="field-light-toggle" type="button" aria-pressed="false">반사 끄기</button>
    </div>
    <small class="field-caption" aria-live="polite" hidden>차량·신호·표지판은 가상 연출입니다</small>`;
  const toggle = mount.querySelector('.field-toggle');
  const panel = mount.querySelector('.field-tools');
  const caption = mount.querySelector('.field-caption');
  const place = mount.querySelector('.field-place');
  const lightToggle = mount.querySelector('.field-light-toggle');
  const materialTools = mount.querySelector('.field-material-tools');
  const roadView = mount.querySelector('.field-road-view');
  const hint=caption.textContent;
  const nightToggle = mount.querySelector('.field-night-toggle');
  // The main map keeps a single dock across all scales. The itinerary map
  // has its own toggle and collapsible trip panel.
  const fixed = Boolean(overviewCamera);
  function syncDock(active) {
    nightToggle.disabled = lightToggle.disabled = !active;
    caption.textContent = active ? hint : '야간과 반사 설정은 3D 현장에서 사용할 수 있어요';
  }
  if (fixed) {
    toggle.hidden = true;
    roadView.textContent = '3D 현장';
    roadView.title = '가까운 도로를 따라 전방 보기';
    panel.setAttribute('aria-label', '지도 이동 및 회전');
    panel.hidden = materialTools.hidden = caption.hidden = false;
    panel.inert = materialTools.inert = true;
    lightToggle.setAttribute('aria-pressed', 'true');
    syncDock(false);
  }
  const field = attachFieldView(map, {overviewCamera, onLight(enabled, active) {
    if (fixed && !active) return;
    lightToggle.setAttribute('aria-pressed', String(enabled));
    lightToggle.textContent = enabled ? '반사 끄기' : '반사 켜기';
  }, onChange(active, options) {
    if (fixed) {
      syncDock(active);
      onChange?.(active, options);
      return;
    }
    if (!active && (panel.contains(document.activeElement) || materialTools.contains(document.activeElement))) toggle.focus();
    mount.parentElement?.classList.toggle('field-on', active);
    toggle.textContent = active ? '평면 보기' : '3D 현장';
    toggle.setAttribute('aria-pressed', String(active));
    place.hidden = !active;
    panel.hidden = !active;
    materialTools.hidden = !active;
    caption.textContent=hint;
    caption.hidden = !active;
    onChange?.(active, options);
  }});
  map.once('load', () => {
    toggle.disabled = false;
    if (fixed) panel.inert = materialTools.inert = false;
  });
  toggle.addEventListener('click', () => field.isActive() ? field.exit() : field.enter());
  nightToggle.addEventListener('click', () => {
    const night=field.toggleNight();
    nightToggle.setAttribute('aria-pressed',String(night));
    nightToggle.textContent=night?'낮 보기':'밤 보기';
    place.querySelector('span').textContent=night?'비 오는 밤 · 네온 거리':'맑은 낮 · 거리 보기';
  });
  lightToggle.addEventListener('click', () => field.toggleLight());
  roadView.addEventListener('click', () => {
    if (!field.isActive()) {
      field.enter();
      return;
    }
    caption.textContent=field.followRoad() ? hint : '가까운 도로가 없어요. 도로 쪽으로 이동해 주세요.';
  });
  panel.addEventListener('click', ({target}) => {
    const cmd = target.closest('button')?.dataset.field;
    if (cmd === 'left' || cmd === 'right') field.turn(cmd === 'left' ? -18 : 18);
    if (cmd === 'north') field.resetBearing();
    if (cmd === 'forward' || cmd === 'back') field.walk(cmd === 'forward' ? FIELD.stepMetres : -FIELD.stepMetres);
  });
  map.getContainer().addEventListener('keydown', event => {
    if (event.key === 'Escape' && field.isActive() && !event.defaultPrevented) field.exit();
  });
  return field;
}
