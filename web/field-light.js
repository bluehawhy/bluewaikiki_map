// Stylized specular light drawn only on the map's real road and water layers.
// The map renderer clips each projected texture to the underlying geometry.
const TAU = Math.PI * 2;
const SOURCE_LAYERS = ['water', 'major-roads', 'local-roads'];
const FIRST_LANE = 'road-lane-center-two-way';
const imageIds = {water: 'bw-water-glint', road: 'bw-wet-asphalt'};
const layerPrefix = 'bw-light-';
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const fract = x => x - Math.floor(x);
const bell = (x, width) => Math.exp(-((x / width) ** 2));
const wrapDist = (x, y) => Math.abs(fract(x - y + .5) - .5);

export function reflectedLight({bearing, pitch}) {
  const sun = .5 + .5 * Math.cos((bearing - 105) * Math.PI / 180);
  const grazing = clamp((pitch - 42) / 35);
  return {warm: .48 + .52 * sun ** 2, scale: .43 + .57 * grazing};
}

// Power-of-two and phase-periodic, so tile boundaries never give away a seam.
// Bytes are straight RGBA. Alpha is deliberately capped so lane paint and
// basemap symbols stay readable; this is not a ray-traced mirror.
export function reflectionImage(surface, phase = 0, {warm = .6, scale = 1} = {}) {
  const road = surface === 'road';
  const width = road ? 256 : 128, height = road ? 32 : 128;
  const data = new Uint8Array(width * height * 4);
  const sun = clamp(warm), strength = clamp(scale);
  const t = fract(phase) * TAU;
  for (let x = 0; x < width; x++) {
    const u = x / width, a = u * TAU;
    const roadPools = .68 * bell(wrapDist(u, .22), .115) + .49 * bell(wrapDist(u, .73), .10);
    const streak = bell(wrapDist(u, .19), .085) + .61 * bell(wrapDist(u, .68), .15);
    const shifts = .06 * Math.sin(a * 2) + .034 * Math.sin(a * 3 + .5);
    for (let y = 0; y < height; y++) {
      const v = y / height, b = v * TAU;
      let r, g, blue, alpha;
      if (road) {
        const lanes = bell(v - .23 - shifts, .105) + .76 * bell(v - .72 + shifts, .115);
        const puddle = roadPools * (.24 + .76 * lanes);
        const glint = streak * bell(v - .37 + .05 * Math.sin(a * 3), .048);
        const texture = .78 + .14 * Math.sin(a * 19 + b * 7) + .08 * Math.sin(a * 53 - b * 10);
        const warmth = clamp(sun * (.12 + glint * .75));
        r = 154 + warmth * 101; g = 195 + warmth * 40; blue = 225 - warmth * 56;
        alpha = (8 + puddle * 57 + glint * 58 * sun) * texture * strength;
        alpha *= clamp(Math.min(v, 1 - v) * 11);
      } else {
        const ripples = .5 + .5 * Math.sin(b * 8 + .49 * Math.sin(a + t) + .22 * Math.sin(a * 3 - b * 2) + t);
        const broken = .5 + .5 * Math.sin(a * 5 + b * 3 - t);
        const shimmer = ripples ** 5 * (.14 + .86 * broken ** 2);
        const flow = .5 + .5 * Math.sin(a * 3 - b * 2 + t);
        const sweep = .5 + .5 * Math.sin(a + b + .30 * Math.sin(t));
        const shine = shimmer * (.28 + .72 * sweep);
        const warmth = clamp(sun * (shine * .8 + .12));
        r = 153 + warmth * 102; g = 210 + warmth * 28; blue = 234 - warmth * 62;
        alpha = (9 + flow * 20 + shine * (62 + sun * 58)) * strength;
      }
      const i = (y * width + x) * 4;
      data[i] = Math.round(r); data[i+1] = Math.round(g); data[i+2] = Math.round(blue);
      data[i+3] = Math.round(clamp(alpha, 0, 158));
    }
  }
  return {width, height, data};
}

export function attachSurfaceLight(map, {
  request = cb => globalThis.requestAnimationFrame?.(cb),
  cancel = id => globalThis.cancelAnimationFrame?.(id),
  media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'),
  doc = globalThis.document,
  sourceLayers = SOURCE_LAYERS, beforeLane = FIRST_LANE,
  onAvailability = () => {},
} = {}) {
  let active = false, installed = [], ticket, last = -Infinity;
  let phase = 0, prev, intensity;
  const viewLight = () => reflectedLight({bearing:map.getBearing(),pitch:map.getPitch()});
  const onVisible = () => restart();
  const onMotion = () => restart();

  function paint(resetRoad, now) {
    intensity = viewLight();
    if (resetRoad && map.hasImage(imageIds.road)) {
      map.updateImage(imageIds.road, reflectionImage('road', 0, intensity));
    }
    if (map.hasImage(imageIds.water)) map.updateImage(imageIds.water, reflectionImage('water', now, intensity));
  }
  const mayAnimate = () => active && !media?.matches && !doc?.hidden && map.hasImage(imageIds.water);
  function frame(ms) {
    ticket = undefined;
    if (!mayAnimate()) return;
    if (ms - last >= 165) {
      if (prev !== undefined) phase = fract(phase + Math.min(ms - prev, 350) / 8200);
      prev = last = ms;
      paint(false, phase);
    }
    ticket = request(frame);
  }
  function stop() {
    if (ticket !== undefined) cancel(ticket);
    ticket = prev = undefined;
    last = -Infinity;
  }
  function restart() {
    stop();
    if (!active || !installed.length || doc?.hidden) return;
    paint(true, phase);
    if (mayAnimate()) ticket = request(frame);
  }
  function install() {
    if (!map.getStyle || !map.addImage || !map.hasImage || !map.updateImage) return false;
    const style = map.getStyle();
    const layers = style?.layers || [];
    const enabled = [];
    for (const originalId of sourceLayers) {
      const idx = layers.findIndex(s => s.id === originalId);
      if (idx < 0) continue;
      const original = layers[idx];
      if (!map.getSource(original.source)) continue;
      const water = originalId === 'water';
      if (original.type !== (water ? 'fill' : 'line')) continue;
      const kind = water ? 'water' : 'road';
      const sprite = imageIds[kind], id = layerPrefix + originalId;
      if (!map.hasImage(sprite)) map.addImage(sprite, reflectionImage(kind, 0, viewLight()));
      if (!map.getLayer(id)) {
        const paint = water ? {'fill-pattern':sprite, 'fill-opacity':.9} : {
          'line-pattern':sprite,
          'line-width':map.getPaintProperty(originalId,'line-width') ?? 4,
          'line-opacity':originalId.includes('asphalt') ? .94 : originalId === 'major-roads' ? .87 : .69,
        };
        const before = water ? layers[idx + 1]?.id : layers.find(s => s.id === beforeLane)?.id;
        map.addLayer({
          id, type: original.type, source: original.source,
          ...(original['source-layer'] && {'source-layer':original['source-layer']}),
          ...(original.filter && {filter:original.filter}),
          minzoom:original.minzoom ?? 0, maxzoom:original.maxzoom ?? 24,
          layout:{visibility:'none',...(!water && {'line-cap':'butt','line-join':'round'})},
          paint,
        }, before);
      }
      enabled.push(id);
    }
    installed = enabled;
    return !!installed.length;
  }
  function setActive(wanted) {
    active = false;
    stop();
    for (const id of installed) if (map.getLayer(id)) map.setLayoutProperty(id,'visibility','none');
    if (wanted) {
      try {
        active = install();
        for (const id of installed) map.setLayoutProperty(id,'visibility','visible');
        restart();
      } catch (error) {
        active = false;
        for (const id of installed) if (map.getLayer(id)) map.setLayoutProperty(id,'visibility','none');
        console.warn('Field reflection unavailable; keeping the base map.',error);
      }
    }
    onAvailability(active);
    return active;
  }
  function syncWidth(id, width) {
    const target = layerPrefix + id;
    if (map.getLayer(target)) map.setPaintProperty(target,'line-width',width);
  }
  map.on('moveend',onMotion);
  media?.addEventListener?.('change',onVisible);
  doc?.addEventListener?.('visibilitychange',onVisible);
  return {setActive,syncWidth,isActive:()=>active,destroy() {
    setActive(false);
    map.off('moveend',onMotion);
    media?.removeEventListener?.('change',onVisible);
    doc?.removeEventListener?.('visibilitychange',onVisible);
    for (const id of installed) if (map.getLayer(id)) map.removeLayer(id);
    if (map.hasImage) for (const id of Object.values(imageIds)) if (map.hasImage(id)) map.removeImage(id);
  }};
}
