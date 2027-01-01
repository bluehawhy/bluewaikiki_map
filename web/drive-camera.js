// MapLibre pitch is measured from straight down. Match drive/shaders.js's
// focal length and horizon using CSS pixels, independent of devicePixelRatio.
export const OVERVIEW_ZOOM = 17.5;
export const STREET_ZOOM = 20;
export const MAX_PITCH = 89;
const degrees = 180 / Math.PI;

export function createDriveCamera(map) {
  let active = false;
  let originalFov, focal;
  function measure() {
    const {clientWidth: w, clientHeight: h} = map.getContainer();
    const height = Math.max(1, h);
    focal = Math.max(height * .83, w * .65);
    return 2 * Math.atan(.5 * height / focal) * degrees;
  }
  measure();

  // Keep the eye above the pavement on short landscape screens and
  // prevent it rising to second-storey height on tall tablets.
  const distanceAtStreet = lat => focal * 40075016.6856 * Math.cos(lat / degrees) / (512 * 2 ** STREET_ZOOM);
  function streetPitch(lat) {
    const ratio = 1.7 / Math.max(1.7,distanceAtStreet(lat));
    return Math.max(78,Math.min(MAX_PITCH,Math.acos(ratio)*degrees));
  }
  function pitchAt(zoom,lat=map.getCenter().lat) {
    const t = Math.max(0, Math.min(1, (zoom - OVERVIEW_ZOOM) / (STREET_ZOOM - OVERVIEW_ZOOM)));
    return 45 + (streetPitch(lat) - 45) * t * t * (3 - 2 * t);
  }
  // The map center is the aim point on the ground, ahead of the driver's eye.
  function lookAhead(lat) {
    if (!active) measure();
    return distanceAtStreet(lat) * Math.sin(streetPitch(lat) / degrees);
  }
  const followZoom = ({zoom,center}) => ({pitch: pitchAt(zoom,center?.lat)});
  function resize() {
    map.setVerticalFieldOfView(measure());
    if (active && originalFov!=null && !map.isMoving?.()) followPitch();
  }
  function followPitch() {
    const pitch = pitchAt(map.getZoom());
    if (Math.abs(map.getPitch() - pitch) > .01) map.setPitch(pitch);
  }
  function follow() {
    if (!active) return;
    // Apply in the same camera frame. Calling setPitch from 'zoom' cancels
    // wheel momentum, pinches and zoom button animations.
    map.setTransformCameraUpdate(followZoom);
    followPitch();
  }
  function enter(options) {
    if (!active) {
      map.stop();
      active = true;
      originalFov = map.getVerticalFieldOfView();
      map.setVerticalFieldOfView(measure());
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
