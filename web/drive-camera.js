// MapLibre pitch is measured from straight down. Match drive/shaders.js's
// focal length and horizon using CSS pixels, independent of devicePixelRatio.
export const OVERVIEW_ZOOM = 17.5;
export const STREET_ZOOM = 20;
export const MAX_PITCH = 89;
const degrees = 180 / Math.PI;

export function createDriveCamera(map) {
  let active = false;
  let originalFov, streetPitch, focal;
  function measure() {
    const {clientWidth: w, clientHeight: h} = map.getContainer();
    const height = Math.max(1, h);
    focal = Math.max(height * .83, w * .65);
    const horizonOffset = height * (w > h ? .06 : .037);
    streetPitch = Math.min(MAX_PITCH, 90 - Math.atan(horizonOffset / focal) * degrees);
    return 2 * Math.atan(.5 * height / focal) * degrees;
  }
  measure();

  function pitchAt(zoom) {
    const t = Math.max(0, Math.min(1, (zoom - OVERVIEW_ZOOM) / (STREET_ZOOM - OVERVIEW_ZOOM)));
    return 45 + (streetPitch - 45) * t * t * (3 - 2 * t);
  }
  // The map center is the aim point on the ground, ahead of the driver's eye.
  function lookAhead(lat) {
    if (!active) measure();
    const metresPerPixel = 40075016.6856 * Math.cos(lat / degrees) / (512 * 2 ** STREET_ZOOM);
    return focal * metresPerPixel * Math.sin(streetPitch / degrees);
  }
  const followZoom = ({zoom}) => ({pitch: pitchAt(zoom)});
  function resize() {
    map.setVerticalFieldOfView(measure());
  }
  function follow() {
    if (!active) return;
    // Apply in the same camera frame. Calling setPitch from 'zoom' cancels
    // wheel momentum, pinches and zoom button animations.
    map.setTransformCameraUpdate(followZoom);
    const pitch = pitchAt(map.getZoom());
    if (Math.abs(map.getPitch() - pitch) > .01) map.setPitch(pitch);
  }
  function enter(options) {
    if (!active) {
      map.stop();
      active = true;
      originalFov = map.getVerticalFieldOfView();
      resize();
      map.on('resize', resize);
      // Let the first animation tilt up from 2D before locking to the curve.
      map.once('moveend', follow);
    }
    map.easeTo({...options, pitch: pitchAt(options.zoom)});
  }
  function exit() {
    if (!active) return;
    active = false;
    map.off('moveend', follow);
    map.off('resize', resize);
    map.setTransformCameraUpdate(null);
    map.setVerticalFieldOfView(originalFov);
  }
  return {enter, exit, pitchAt, lookAhead, isActive: () => active};
}
