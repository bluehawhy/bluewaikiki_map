import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.17.0/dist/maplibre-gl.mjs';
import {createMap, DEFAULT_ROAD_STYLE_WIDTHS, normalizeRoadStyleWidths} from './map.js?v=20261230';
import {FIELD, mountFieldControls} from './field-view.js?v=street-1231b';
import {mountUserLocation} from './user-location.js?v=20261217h';

const status = document.getElementById('map-status');
const dot = document.getElementById('map-dot');
const modeButton = document.getElementById('toggle-3d');
const zoomLevelValue = document.getElementById('zoom-level-value');
const dialog = document.getElementById('feature-modal');
const copyStatus = document.getElementById('feature-modal-copy-status');
const roadStyleButton = document.getElementById('road-style-toggle');
const roadStylePanel = document.getElementById('road-style-panel');
const centerWidthInput = document.getElementById('center-line-width');
const roadWidthInput = document.getElementById('road-width');
const centerWidthValue = document.getElementById('center-line-width-value');
const roadWidthValue = document.getElementById('road-width-value');
const ROAD_STYLE_STORAGE_KEY = 'bluewaikiki-map-road-widths-v3';
// The v3 key deliberately does not migrate old overrides: all browsers
// should start from the newly approved project-wide 2x / 1.5px defaults.
function readRoadStyleWidths() {
  try {
    const value = window.localStorage.getItem(ROAD_STYLE_STORAGE_KEY);
    if (value) return normalizeRoadStyleWidths(JSON.parse(value));
  } catch (error) {
    console.warn('Could not read saved road styling:', error);
  }
  return {...DEFAULT_ROAD_STYLE_WIDTHS};
}

function storeRoadStyleWidths(values) {
  try {
    window.localStorage.setItem(ROAD_STYLE_STORAGE_KEY, JSON.stringify(values));
  } catch (error) {
    console.warn('Road style settings could not be saved:', error);
  }
}

const savedRoadStyleWidths = readRoadStyleWidths();

function reflectRoadStyleWidths(values) {
  // Cached HTML can temporarily be older than main.js after a deployment.
  // Never prevent the map from starting when a settings widget is missing.
  if (roadWidthInput) roadWidthInput.value = String(values.road);
  if (centerWidthInput) centerWidthInput.value = String(values.center);
  if (roadWidthValue) roadWidthValue.textContent = values.road.toFixed(2) + '배';
  if (centerWidthValue) centerWidthValue.textContent = values.center.toFixed(2) + 'px';
}

function setRoadStylePanelOpen(open) {
  if (!roadStylePanel || !roadStyleButton) return;
  roadStylePanel.hidden = !open;
  roadStyleButton.setAttribute('aria-expanded', String(open));
  roadStyleButton.setAttribute('aria-label', open ? '도로 폭 설정 닫기' : '도로 폭 설정 열기');
}

function applyRoadStyleWidths(values) {
  const next = (controller && typeof controller.setRoadStyleWidths === 'function')
    ? controller.setRoadStyleWidths(values) : normalizeRoadStyleWidths(values);
  reflectRoadStyleWidths(next);
  storeRoadStyleWidths(next);
}

// The road controls are optional: a stale/cached layout must not leave
// the entire map blank. The map is initialized independently below.
if (roadStyleButton && roadStylePanel && centerWidthInput && roadWidthInput &&
    centerWidthValue && roadWidthValue &&
    document.getElementById('road-style-close') &&
    document.getElementById('road-style-reset')) {
  reflectRoadStyleWidths(savedRoadStyleWidths);
  roadStyleButton.addEventListener('click', () => {
    setRoadStylePanelOpen(roadStylePanel.hidden);
  });
  document.getElementById('road-style-close').addEventListener('click', () => {
    setRoadStylePanelOpen(false);
    roadStyleButton.focus();
  });
  roadWidthInput.addEventListener('input', () =>
    applyRoadStyleWidths({road: Number(roadWidthInput.value)}));
  centerWidthInput.addEventListener('input', () =>
    applyRoadStyleWidths({center: Number(centerWidthInput.value)}));
  document.getElementById('road-style-reset').addEventListener('click', () =>
    applyRoadStyleWidths({...DEFAULT_ROAD_STYLE_WIDTHS}));
  document.addEventListener('pointerdown', event => {
    if (!roadStylePanel.hidden &&
        !roadStylePanel.contains(event.target) &&
        !roadStyleButton.contains(event.target)) {
      setRoadStylePanelOpen(false);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !roadStylePanel.hidden) {
      setRoadStylePanelOpen(false);
      roadStyleButton.focus();
    }
  });
} else {
  console.warn('Road-width controls are unavailable in this layout; continuing map startup.');
}
let selectedJSON = '';
let controller;

function updateStatus(message, kind = '') {
  status.textContent = message;
  dot.className = 'map-status-panel__dot' + (kind ? ' ' + kind : '');
}

function updateModeButton(is3D) {
  modeButton.textContent = is3D ? '2D' : '3D';
  modeButton.setAttribute('aria-pressed', String(is3D));
  modeButton.setAttribute('aria-label', is3D ? '2D 평면 지도 보기' : '3D 지도 보기');
  modeButton.title = is3D ? '2D 지도로 전환' : '3D 지도 보기';
  updateStatus(is3D
    ? '3D 지도 · 확대하면 도로 전방, 축소하면 45°로 보여요.'
    : '2D 지도 모드 · 도로나 건물을 눌러 속성을 확인하세요.', 'ready');
}

function appendPairs(parent, entries) {
  parent.replaceChildren();
  if (entries.length === 0) {
    const message = document.createElement('p');
    message.className = 'feature-modal__empty';
    message.textContent = '현재 확대 수준의 타일에는 별도 속성이 없습니다.';
    parent.append(message);
    return;
  }
  for (const [key, value] of entries) {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = key;
    const description = document.createElement('dd');
    description.textContent = value === null ? 'null'
      : typeof value === 'object' ? JSON.stringify(value) : String(value);
    row.append(term, description);
    parent.append(row);
  }
}

function inspectFeature(selection) {
  const {kind, source, sourceLayer, styleLayer, feature} = selection;
  const properties = feature.properties || {};
  const title = kind === 'building'
    ? '건물 속성 정보' : '도로 속성 정보';
  const name = properties['name:ko'] || properties.name || properties.ref || '';
  document.getElementById('feature-kind').textContent = kind === 'building'
    ? '건물 · OpenMapTiles building' : '도로 · OpenMapTiles transportation';
  document.getElementById('feature-modal-title').textContent = name
    ? title + ' · ' + name : title;
  document.getElementById('feature-modal-note').textContent = kind === 'building'
    ? '실제 벡터 타일 건물 객체입니다. 높이는 추정값일 수 있고, 원본 OSM의 모든 속성이 포함되지는 않습니다.'
    : '현재 화면의 도로 타일 구간입니다. 원본 OSM의 도로 전체가 아니라 타일 경계에서 나뉜 일부일 수 있습니다.';
  appendPairs(document.getElementById('feature-modal-meta'), [
    ['데이터 소스', source],
    ['벡터 레이어', sourceLayer],
    ['지도 스타일 레이어', styleLayer],
    ['객체 ID', feature.id ?? '제공되지 않음'],
    ['좌표 형식', feature.geometry?.type || '알 수 없음'],
  ]);
  appendPairs(document.getElementById('feature-modal-properties'),
    Object.entries(properties).sort(([a],[b]) => a.localeCompare(b)));
  selectedJSON = JSON.stringify({
    type: 'Feature',
    ...(feature.id === undefined ? {} : {id: feature.id}),
    source,
    sourceLayer,
    styleLayer,
    properties,
    geometry: feature.geometry,
  }, null, 2);
  document.getElementById('feature-modal-json').textContent = selectedJSON;
  copyStatus.textContent = '';
  dialog.querySelector('details').open = false;
  if (!dialog.open) dialog.showModal();
}

function clearDialog() {
  if (dialog.open) dialog.close();
}

dialog.addEventListener('click', event => {
  // A native <dialog> dispatches backdrop clicks to the dialog itself.
  // Only close when the pointer is outside its visible rectangle so clicks
  // on the modal content (including blank/padded areas) do not dismiss it.
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  const outside = event.clientX < bounds.left || event.clientX > bounds.right
    || event.clientY < bounds.top || event.clientY > bounds.bottom;
  if (outside) dialog.close();
});

dialog.addEventListener('close', () => controller?.clearFeatureSelection());
document.getElementById('feature-modal-close').addEventListener('click', () => dialog.close());
document.getElementById('feature-modal-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(selectedJSON);
    copyStatus.textContent = 'JSON을 복사했어요.';
  } catch {
    copyStatus.textContent = '복사할 수 없습니다. 보안 연결(HTTPS)을 확인해 주세요.';
  }
});

try {
  controller = createMap({
    lib: maplibregl,
    container: 'map',
    roadStyleWidths: savedRoadStyleWidths,
    onReady: () => {
      if (roadStyleButton && roadStylePanel && roadWidthInput && centerWidthInput) {
        roadStyleButton.disabled = false;
        centerWidthInput.disabled = false;
        roadWidthInput.disabled = false;
      }
      if (modeButton) modeButton.disabled = false;
      updateModeButton(false);
    },
    onModeChange: updateModeButton,
    onFeatureSelect: inspectFeature,
    onFeatureClear: clearDialog,
    onError: () => updateStatus('일부 지도 타일을 불러오지 못했습니다. 네트워크를 확인해 주세요.', 'error'),
  });
  const updateZoomLevel = () => {
    if (zoomLevelValue) zoomLevelValue.textContent = controller.map.getZoom().toFixed(1);
  };
  // MapLibre emits zoom for wheel/pinch gestures, buttons, flyTo and 2D/3D transitions.
  controller.map.on('zoom', updateZoomLevel);
  updateZoomLevel();

  document.getElementById('zoom-in').addEventListener('click', controller.zoomIn);
  document.getElementById('zoom-out').addEventListener('click', controller.zoomOut);
  const field = mountFieldControls(controller.map, document.getElementById('field-ui'), (enabled, options) => {
    controller.setFieldEnabled(enabled, options);
  }, controller.camera);
  mountUserLocation(controller.map,maplibregl,document.getElementById('user-location'),{
    isField:field.isActive,trigger:document.getElementById('locate-me'),
  });
  modeButton?.addEventListener('click', () => {
    if (!controller.is3DEnabled() && controller.map.getZoom() >= FIELD.enterZoom) {
      field.enter({align:false});
      return;
    }
    if (controller.is3DEnabled()) field.exit({camera:false});
    controller.toggle3D();
  });
} catch (error) {
  console.error('Map preview initialization failed:', error);
  updateStatus('지도를 시작하지 못했습니다. WebGL 지원과 네트워크를 확인해 주세요.', 'error');
}

// The optional driving view must never block the map or the Jeju itinerary.
import('./drive/drive.js?v=20261222').then(({mountDrive})=>mountDrive(controller?.map))
  .catch(error=>{
    document.getElementById('drive-launch')?.remove();
    console.warn('Drive view unavailable',error);
  });
