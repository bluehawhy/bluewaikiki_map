// Shared low-angle map view. Uses the existing vector tiles; no street photos
// or geolocation permission, and no requests to a new tile provider.
export const FIELD = Object.freeze({enterZoom: 17.5, exitZoom: 16.7, pitch: 77, stepMetres: 35});
export const FIELD_BUILDINGS = 'bw-field-buildings';
const flatLayers = ['buildings', 'road-labels', 'road-number-labels',
  'bluewaikiki-3d-buildings', 'bluewaikiki-3d-buildings-with-data'];
const SKY = {
  'sky-color': '#80b5d3', 'sky-horizon-blend': .65,
  'horizon-color': '#f0eee1', 'horizon-fog-blend': 0, 'atmosphere-blend': .2,
};
const LIGHT = {anchor: 'viewport', color: '#fff3dc', intensity: .45, position: [1.4, 230, 38]};
const GROUND = [
  ['paper', 'background-color', '#dbe1d6'],
  ['natural-landcover', 'fill-color', '#aec39d'], ['parks', 'fill-color', '#a7c098'],
  ['water', 'fill-color', '#76a9c2'],
  ['major-roads-border', 'line-color', '#bfc4bf'], ['local-roads-border', 'line-color', '#bfc4bf'],
  ['major-roads', 'line-color', '#606c72'], ['local-roads', 'line-color', '#788489'],
  ['road-lane-center-two-way', 'line-color', '#ffd785'],
];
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
      'fill-extrusion-color': ['case', ['has', 'render_height'], '#eddbbc', '#e0d6c0'],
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

export function attachFieldView(map, {onChange = () => {}} = {}) {
  let ready = false, active = false, armed = true, view, appearance;
  function applyStyle() {
    if (!active) return;
    addBuildings(map);
    const visibility = new Map();
    for (const id of flatLayers) {
      if (!map.getLayer(id)) continue;
      visibility.set(id, map.getLayoutProperty(id, 'visibility') || 'visible');
      map.setLayoutProperty(id, 'visibility', 'none');
    }
    const paint = [];
    for (const [id, property, color] of GROUND) {
      if (!map.getLayer(id)) continue;
      paint.push([id, property, map.getPaintProperty(id, property)]);
      map.setPaintProperty(id, property, color);
    }
    appearance = {visibility, paint, sky: map.getSky?.(), light: map.getLight?.()};
    if (map.getLayer(FIELD_BUILDINGS)) map.setLayoutProperty(FIELD_BUILDINGS, 'visibility', 'visible');
    // Atmosphere is optional; geometry and controls still work without it.
    try { map.setSky?.(SKY); map.setLight?.(LIGHT); } catch (error) {
      console.warn('Field view atmosphere unavailable:', error);
    }
  }
  function restoreStyle() {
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
  function enter() {
    if (!ready || active) return false;
    const zoom = map.getZoom();
    view = {pitch: map.getPitch(), bearing: map.getBearing()};
    active = true;
    applyStyle();
    onChange(true);
    map.easeTo({pitch: FIELD.pitch, zoom: Math.max(zoom, FIELD.enterZoom),
      bearing: Math.abs(view.bearing) > .1 ? view.bearing : -18, duration: reducedMotion() ? 0 : 540});
    return true;
  }
  function exit({manual = true, camera = true} = {}) {
    if (manual) armed = map.getZoom() <= FIELD.exitZoom;
    if (!active) return false;
    active = false;
    restoreStyle();
    onChange(false);
    if (camera) map.easeTo({...view, duration: reducedMotion() ? 0 : 420});
    return true;
  }
  function onZoomEnd() {
    const zoom = map.getZoom();
    if (zoom <= FIELD.exitZoom) {
      armed = true;
      if (active) exit({manual: false});
    } else if (ready && armed && !active && zoom >= FIELD.enterZoom) enter();
  }
  const onLoad = () => {ready = true;};
  map.on('load', onLoad);
  map.on('style.load', applyStyle);
  map.on('zoomend', onZoomEnd);
  return {
    enter, exit, isActive: () => active,
    turn(delta) {
      if (active) map.easeTo({bearing: map.getBearing() + delta, duration: reducedMotion() ? 0 : 220});
    },
    walk(metres) {
      if (active) map.easeTo({center: stepToward(map.getCenter(), map.getBearing(), metres),
        duration: reducedMotion() ? 0 : 420});
    },
    destroy() {
      exit({camera:false});
      map.off('load', onLoad); map.off('style.load', applyStyle); map.off('zoomend', onZoomEnd);
    },
  };
}

export function mountFieldControls(map, mount, onChange) {
  if (!mount) return attachFieldView(map, {onChange});
  mount.innerHTML = `<button class="field-toggle" type="button" aria-pressed="false" disabled>3D 현장</button>
    <div class="field-tools" hidden role="group" aria-label="현장 시점 이동">
      <button type="button" data-field="left" aria-label="왼쪽 보기" title="왼쪽 보기">↶</button>
      <button type="button" data-field="forward" aria-label="앞으로 35미터" title="앞으로 35미터">↑</button>
      <button type="button" data-field="back" aria-label="뒤로 35미터" title="뒤로 35미터">↓</button>
      <button type="button" data-field="right" aria-label="오른쪽 보기" title="오른쪽 보기">↷</button>
    </div>
    <small class="field-caption" hidden>지도 데이터 기반 3D · 건물 높이는 추정값일 수 있음</small>`;
  const toggle = mount.querySelector('.field-toggle');
  const panel = mount.querySelector('.field-tools');
  const caption = mount.querySelector('.field-caption');
  const field = attachFieldView(map, {onChange(active) {
    if (!active && panel.contains(document.activeElement)) toggle.focus();
    mount.parentElement?.classList.toggle('field-on', active);
    toggle.textContent = active ? '현장 나가기' : '3D 현장';
    toggle.setAttribute('aria-pressed', String(active));
    panel.hidden = !active;
    caption.hidden = !active;
    onChange?.(active);
  }});
  map.once('load', () => {toggle.disabled = false;});
  toggle.addEventListener('click', () => field.isActive() ? field.exit() : field.enter());
  panel.addEventListener('click', ({target}) => {
    const cmd = target.closest('button')?.dataset.field;
    if (cmd === 'left' || cmd === 'right') field.turn(cmd === 'left' ? -18 : 18);
    if (cmd === 'forward' || cmd === 'back') field.walk(cmd === 'forward' ? FIELD.stepMetres : -FIELD.stepMetres);
  });
  map.getContainer().addEventListener('keydown', event => {
    if (event.key === 'Escape' && field.isActive() && !event.defaultPrevented) field.exit();
  });
  return field;
}
