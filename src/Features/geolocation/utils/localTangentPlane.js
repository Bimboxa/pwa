import {
  meridionalRadius,
  primeVerticalRadius,
} from "../../satelliteMap/utils/ccProjection.js";

const DEG = Math.PI / 180;

// Local tangent plane around a reference { lat, lng } (WGS84 / GRS80):
// metres towards the east and the north of the reference. The radii of
// curvature are taken at the mid latitude, which keeps the error far below
// a millimetre per kilometre at the scale of a construction site.

/** { lat, lng } → { east, north } (metres from `ref`). */
export function latLngToEastNorth(ref, latLng) {
  const midLat = (ref.lat + latLng.lat) / 2;
  return {
    east:
      primeVerticalRadius(midLat) *
      Math.cos(midLat * DEG) *
      (latLng.lng - ref.lng) *
      DEG,
    north: meridionalRadius(midLat) * (latLng.lat - ref.lat) * DEG,
  };
}

/** { east, north } (metres from `ref`) → { lat, lng }. */
export function eastNorthToLatLng(ref, { east, north }) {
  let lat = ref.lat + north / meridionalRadius(ref.lat) / DEG;
  // the mid latitude depends on the result: two refinements converge
  for (let i = 0; i < 2; i += 1) {
    lat = ref.lat + north / meridionalRadius((ref.lat + lat) / 2) / DEG;
  }
  const midLat = (ref.lat + lat) / 2;
  const lng =
    ref.lng +
    east / (primeVerticalRadius(midLat) * Math.cos(midLat * DEG)) / DEG;
  return { lat, lng };
}
