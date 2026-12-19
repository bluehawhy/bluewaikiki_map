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
  return {warm: .48 + .52 * sun ** 2, scale: .32 + .68 * grazing};
}

// Power-of-two and phase-periodic, so tile boundaries never give away a seam.
// Bytes are straight RGBA. Alpha is deliberately capped so lane paint and
// basemap symbols stay readable; this is not a ray-traced mirror.
export function reflectionImage(surface, phase = 0, {warm = .6, scale = 1, neon = false} = {}) {
  const road = surface === 'road';
  const width = road ? 512 : 128, height = road ? 64 : 128;
  const data = new Uint8Array(width * height * 4);
  const sun = clamp(warm), strength = clamp(scale);
  const t = fract(phase) * TAU;
  for (let x = 0; x < width; x++) {
    const u = x / width, a = u * TAU;
    // Uneven, lengthwise wet patches; no full-width blue overlay.
    const pools = bell(wrapDist(u,.16),.105) + .79*bell(wrapDist(u,.47),.068) + .93*bell(wrapDist(u,.79),.11);
    const streak = bell(wrapDist(u,.19),.038) + .72*bell(wrapDist(u,.82),.066);
    const shifts = .045*Math.sin(a*2) + .027*Math.sin(a*5+.5);
    const blocks = .5 + .5*Math.sin(a*9 + .58*Math.sin(a*4));
    for (let y = 0; y < height; y++) {
      const v = y / height, b = v * TAU;
      let r, g, blue, alpha;
      if (road && neon) {
        const cross = Math.sin(a*3)*.095;
        const cyan = bell(wrapDist(u,.18),.074)*bell(v-.27-cross,.18);
        const rose = bell(wrapDist(u,.57),.065)*bell(v-.68+cross,.22);
        const amber = bell(wrapDist(u,.84),.041)*bell(v-.45,.16);
        const total = Math.max(.08,cyan+rose+amber);
        r=(20*cyan+250*rose+253*amber)/total;
        g=(221*cyan+43*rose+163*amber)/total;
        blue=(255*cyan+133*rose+63*amber)/total;
        const ripple=.58+.42*(.5+.5*Math.sin(b*17+a*4+.9*Math.sin(a*8)))**2;
        const grain=.75+.25*Math.sin(a*127+b*29)**2;
        alpha=205*clamp(total)*ripple*grain*strength*clamp(Math.min(v,1-v)*12);
      } else if (road) {
        const wet = clamp(pools*(.91*bell(v-.24-shifts,.107) + bell(v-.70+shifts,.142)
          + .62*bell(v-.48+shifts,.096)));
        const glint = streak*bell(v-.43+.07*Math.sin(a*2),.088);
        const grain = .88 + .075*Math.sin(a*127+b*29) + .045*Math.sin(a*71-b*23);
        // Reflected roadside shapes are an approximation, softened by porous asphalt.
        const silhouette = clamp((blocks-.31)*1.65) * (.73*bell(v-.16,.09) + .64*bell(v-.85,.09));
        const warmth = clamp(sun*(.18 + glint*.78));
        r = 129 + warmth*125 - 105*silhouette;
        g = 184 + warmth*48 - 140*silhouette;
        blue = 222 - warmth*74 - 155*silhouette;
        alpha = (4 + wet*(120 + strength*49) + glint*(85+sun*118) + silhouette*74) * grain * strength;
        alpha *= clamp(Math.min(v, 1-v)*14);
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
      data[i+3] = Math.round(clamp(alpha, 0, road ? 207 : 158));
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
  let neon = false, active = false, installed = [], ticket, last = -Infinity;
  let phase = 0, prev, intensity, roadKey;
  const viewLight = () => reflectedLight({bearing:map.getBearing(),pitch:map.getPitch()});
  const onVisible = () => restart();
  const onMotion = () => restart();

  function paint(resetRoad, now) {
    intensity = viewLight();
    if (resetRoad) paintRoad();

    if (map.hasImage(imageIds.water)) map.updateImage(imageIds.water, reflectionImage('water', now, intensity));
  }
  function paintRoad() {
    if (neon || !active || doc?.hidden || !map.hasImage(imageIds.road)) return;
    const bearing = Math.round(map.getBearing()/6)*6;
    const pitch = Math.round(map.getPitch()/3)*3;
    const key = bearing + ':' + pitch + ':' + neon;
    if (roadKey === key) return;
    roadKey = key;
    map.updateImage(imageIds.road,reflectionImage('road',0,{...reflectedLight({bearing,pitch}),neon}));
  }
  let motionTicket;
  function onRotate() {
    if (!active || motionTicket !== undefined) return;
    motionTicket = request(() => {motionTicket = undefined; paintRoad();});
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
    if (motionTicket !== undefined) cancel(motionTicket);
    motionTicket = roadKey = undefined;
    for (const id of installed) if (map.getLayer(id)) map.setLayoutProperty(id,'visibility','none');
    if (wanted) {
      try {
        active = install();
        for (const id of installed) map.setLayoutProperty(id,'visibility',neon && id!==layerPrefix+'water'?'none':'visible');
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
  map.on('moveend',onMotion);map.on('rotate',onRotate);map.on('pitch',onRotate);
  media?.addEventListener?.('change',onVisible);
  doc?.addEventListener?.('visibilitychange',onVisible);
  return {setActive,setNeon(value) {neon=value;
    for(const id of installed) if(map.getLayer(id))
      map.setLayoutProperty(id,'visibility',active && (!neon || id===layerPrefix+'water')?'visible':'none');
    paintRoad();},syncWidth,isActive:()=>active,destroy() {
    setActive(false);
    map.off('moveend',onMotion);map.off('rotate',onRotate);map.off('pitch',onRotate);
    media?.removeEventListener?.('change',onVisible);
    doc?.removeEventListener?.('visibilitychange',onVisible);
    for (const id of installed) if (map.getLayer(id)) map.removeLayer(id);
    if (map.hasImage) for (const id of Object.values(imageIds)) if (map.hasImage(id)) map.removeImage(id);
  }};
}
