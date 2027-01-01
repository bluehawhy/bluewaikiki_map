// Framework-independent MapLibre adapter. React/Vue can reuse createMap().
import {attachFeatureInspector} from './feature-inspector.js?v=map-0102';
import {streetDesign, FLAT_STREET_LAYERS, PLAN_ZOOM} from './field-roads.js?v=map-0102';
import {createDriveCamera, MAX_PITCH} from './drive-camera.js?v=20261230';
export const INITIAL_VIEW = Object.freeze({
  center: [129.0756, 35.1796], // Bus Timer's Busan/Yeonje-gu anchor
  zoom: 16.2,
});

// Overview extrusions use the same height palette as street mode.
const BUILDING_COLOR = '#c8d4df';
const BUILDING_OPACITY = .96;

// OpenMapTiles may add render_height/min_height automatically at zoom >= 14.
const BUILDING_DATA_COLOR = ['interpolate',['linear'],['to-number',['get','render_height'],6],0,'#e0dad0',12,'#d3dbe0',40,'#a4bdcb',90,'#8baabd'];
const BUILDING_DATA_OPACITY = .98;
const HAS_BUILDING_DATA = [
  'any',
  ['has', 'render_height'],
  ['has', 'render_min_height'],
  ['has', 'colour'],
  ['has', 'hide_3d'],
  ['has', 'name'],
  ['has', 'name:ko'],
];
const BUILDING_LAYER = 'bluewaikiki-3d-buildings';
const BUILDING_DATA_LAYER = 'bluewaikiki-3d-buildings-with-data';
const THREE_D_VIEW = Object.freeze({bearing: -16, minZoom: 15.5});

// Adjustable road surface thickness and centerline width.
// 'road' is the visual multiplier relative to the original 1x road design.
// The underlying MapLibre style JSON now contains the approved 2x surfaces,
// matching 'center' = 1.5px at zoom 17 even outside this web application.
export const DEFAULT_ROAD_STYLE_WIDTHS = Object.freeze({road: 2, center: 1.5});
const ROAD_SURFACE_IDS = Object.freeze([
  'major-roads', 'major-roads-border', 'local-roads', 'local-roads-border',
]);
const ROAD_CENTER_ID = 'road-lane-center-two-way';
const ROAD_SEPARATOR_IDS = Object.freeze([
  'road-lane-two-way-plus-1', 'road-lane-two-way-minus-1',
  'road-lane-two-way-plus-2', 'road-lane-two-way-minus-2',
  'road-lane-one-way-four-lanes',
  'road-lane-one-way-six-lanes-plus', 'road-lane-one-way-six-lanes-minus',
]);

export function normalizeRoadStyleWidths(values = {}) {
  function valueOrDefault(value, fallback, min, max) {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max, n)) * 100) / 100 : fallback;
  }
  return {
    road: valueOrDefault(values.road, DEFAULT_ROAD_STYLE_WIDTHS.road, 0.5, 3),
    center: valueOrDefault(values.center, DEFAULT_ROAD_STYLE_WIDTHS.center, 0.2, 3),
  };
}

// The local map style is based on Bus Timer and now has lane-count-based road widths.
// 3D buildings remain runtime layers so their design stays independent of road styling.
function add3DBuildingLayer(map) {
  if (!map.getSource('openmaptiles')) return;
  const existingBase = map.getLayer('major-place-labels') ? 'major-place-labels' : undefined;
  // fill-extrusion-opacity is *layer-wide* in MapLibre. Use two layers so
  // individual building properties can choose truly different opacities.
  const height = [
    'interpolate', ['linear'], ['zoom'],
    14, 0, 15.5, ['max', 3, ['coalesce', ['get', 'render_height'], 9]],
  ];
  const base = [
    'interpolate', ['linear'], ['zoom'],
    14, 0, 15.5, ['max', 0, ['coalesce', ['get', 'render_min_height'], 0]],
  ];
  for (const variant of [
    {id: BUILDING_LAYER, data: false, color: BUILDING_COLOR, opacity: BUILDING_OPACITY},
    {id: BUILDING_DATA_LAYER, data: true, color: BUILDING_DATA_COLOR, opacity: BUILDING_DATA_OPACITY},
  ]) {
    if (map.getLayer(variant.id)) continue;
    map.addLayer({
      id: variant.id,
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 14,
      filter: ['all',
        ['!=', ['get', 'hide_3d'], true],
        variant.data ? HAS_BUILDING_DATA : ['!', HAS_BUILDING_DATA],
      ],
      layout: {visibility: 'none'},
      paint: {
        'fill-extrusion-color': variant.color,
        'fill-extrusion-opacity': variant.opacity,
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': height,
        'fill-extrusion-base': base,
      },
    }, existingBase);
  }
}

export function createMap({
  lib, container, styleUrl, onReady, onError, onModeChange, onFeatureSelect, onFeatureClear,
  roadStyleWidths: initialRoadStyleWidths = DEFAULT_ROAD_STYLE_WIDTHS,
} = {}) {
  if (!lib?.Map) throw new Error('MapLibre GL JS is not available');
  if (!container) throw new Error('Missing map container');
  let threeDEnabled = false;
  let fieldEnabled = false;
  let roadStyleWidths = normalizeRoadStyleWidths(initialRoadStyleWidths);
  let originalRoadPaint = new Map();
  const map = new lib.Map({
    container,
    style: styleUrl || new URL('./styles/bus_transit_style.json?v=map-0102', import.meta.url).href,
    center: [...INITIAL_VIEW.center],
    zoom: INITIAL_VIEW.zoom,
    minZoom: 3,
    maxZoom: 20,
    maxPitch: MAX_PITCH,
    antialias: true,
    attributionControl: false,
    dragRotate: false,
    touchPitch: false,
    renderWorldCopies: false,
  });
  map.addControl(new lib.AttributionControl({compact: true}), 'bottom-right');
  map.addControl(new lib.ScaleControl({maxWidth:80,unit:'metric'}), 'bottom-left');
  map.touchZoomRotate.disableRotation();
  const camera = createDriveCamera(map);
  const inspector = attachFeatureInspector(map, {
    onSelect: onFeatureSelect,
    onClear: onFeatureClear,
  });

  function updateBuildingLayers() {
    if (fieldEnabled || !map.getSource('openmaptiles')) return;
    add3DBuildingLayer(map);
    for (const id of [BUILDING_LAYER, BUILDING_DATA_LAYER]) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', threeDEnabled ? 'visible' : 'none');
      }
    }
    for (const id of ['building-shade','buildings','road-labels','poi-labels','building-labels']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', threeDEnabled ? 'none' : 'visible');
    }
  }

  function viewOptions(is3D, includeCenter = false) {
    const view = {
      pitch: 0,
      bearing: is3D ? THREE_D_VIEW.bearing : 0,
      zoom: is3D ? Math.max(map.getZoom(), THREE_D_VIEW.minZoom) : map.getZoom(),
      duration: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 0 : 700,
    };
    if (includeCenter) {
      view.center = [...INITIAL_VIEW.center];
      view.zoom = is3D ? THREE_D_VIEW.minZoom : INITIAL_VIEW.zoom;
    }
    if (is3D) view.pitch = camera.pitchAt(view.zoom);
    return view;
  }

  // The original paint properties contain zoom-interpolated expressions.
  // Only scale stop outputs (not zoom keys or class/oneway predicates).
  // This keeps each road class's relative width and one-way factor intact.
  function scaledPaint(original, factor) {
    if (factor === 1) return original;
    if (typeof original === 'number') return original * factor;
    if (!Array.isArray(original) || original[0] !== 'interpolate') return original;
    return original.map((value, i) => {
      if (i < 4 || i % 2 !== 0) return value;
      if (typeof value === 'number') return Math.round(value * factor * 10000) / 10000;
      if (Array.isArray(value)) return ['*', value, factor];
      return value;
    });
  }

  function setRoadPaintOnMap() {
    const plan = streetDesign({plan:true, roadScale:roadStyleWidths.road / DEFAULT_ROAD_STYLE_WIDTHS.road,
      centerScale:roadStyleWidths.center / DEFAULT_ROAD_STYLE_WIDTHS.center});
    for (const layer of plan) {
      if (!map.getLayer(layer.id)) map.addLayer(layer, 'pedestrian-paths');
      else for (const property of ['line-width','line-offset','line-gap-width']) {
        if (layer.paint[property] !== undefined) map.setPaintProperty(layer.id, property, layer.paint[property]);
      }
    }
    function apply(id, property, factor) {
      // Restore the original style on a reset as well as updating custom widths.
      if (!map.getLayer(id)) return;
      const key = id + ':' + property;
      const original = originalRoadPaint.get(key);
      if (original === undefined) return;
      const paint = scaledPaint(original, factor);
      map.setPaintProperty(id, property, paint);
    }
    for (const id of ROAD_SURFACE_IDS) {
      apply(id, 'line-width', roadStyleWidths.road / DEFAULT_ROAD_STYLE_WIDTHS.road);
    }
    for (const id of ROAD_SEPARATOR_IDS) {
      // Move dashed separators with the asphalt width, keeping them aligned
      // with the virtual lane boundaries without changing their stroke width.
      apply(id, 'line-offset', roadStyleWidths.road / DEFAULT_ROAD_STYLE_WIDTHS.road);
    }
    apply(ROAD_CENTER_ID, 'line-width',
      roadStyleWidths.center / DEFAULT_ROAD_STYLE_WIDTHS.center);
  }

  function initializeRoadPaint() {
    originalRoadPaint = new Map();
    for (const layer of map.getStyle().layers) {
      if (FLAT_STREET_LAYERS.includes(layer.id)) map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, PLAN_ZOOM);
    }
    for (const [id, property] of [
      ...ROAD_SURFACE_IDS.map(id => [id, 'line-width']),
      ...ROAD_SEPARATOR_IDS.map(id => [id, 'line-offset']),
      [ROAD_CENTER_ID, 'line-width'],
    ]) {
      if (map.getLayer(id)) {
        originalRoadPaint.set(id + ':' + property, map.getPaintProperty(id, property));
      }
    }
    try {
      setRoadPaintOnMap();
    } catch (error) {
      // Styling preferences are optional. A malformed saved setting must
      // never stop MapLibre's base map or its 'load' lifecycle.
      console.warn('Could not apply road-width preferences; default map style remains.', error);
    }
  }

  // Reapply current widths whenever a framework replaces/reloads the style.
  map.on('style.load', initializeRoadPaint);
  map.on('style.load', updateBuildingLayers);
  map.on('load', () => onReady?.(map));
  map.on('error', event => onError?.(event?.error || new Error('Map tile unavailable')));

  const controller = {
    map, camera,
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    reset: () => map.flyTo({...viewOptions(threeDEnabled, true), essential: true}),
    set3DEnabled(enabled) {
      threeDEnabled = Boolean(enabled);
      updateBuildingLayers();
      inspector.set3DEnabled(threeDEnabled);
      if (threeDEnabled) camera.enter(viewOptions(true));
      else {
        camera.exit();
        map.easeTo(viewOptions(false));
      }
      onModeChange?.(threeDEnabled);
      return threeDEnabled;
    },
    toggle3D() {
      return controller.set3DEnabled(!threeDEnabled);
    },
    is3DEnabled: () => threeDEnabled,
    setFieldEnabled(enabled, {flat = false} = {}) {
      fieldEnabled = Boolean(enabled);
      // The street layer and the overview share the same 3D mode button.
      threeDEnabled = fieldEnabled || (threeDEnabled && !flat);
      onModeChange?.(threeDEnabled);
      inspector.set3DEnabled(threeDEnabled);
      if (!fieldEnabled) updateBuildingLayers();
    },
    setRoadStyleWidths(next) {
      roadStyleWidths = normalizeRoadStyleWidths({...roadStyleWidths, ...next});
      setRoadPaintOnMap();
      return {...roadStyleWidths};
    },
    getRoadStyleWidths: () => ({...roadStyleWidths}),
    clearFeatureSelection: () => inspector.clear(),
    resize: () => map.resize(),
    destroy: () => {
      camera.exit();
      inspector.destroy();
      map.remove();
    },
  };
  return controller;
}
