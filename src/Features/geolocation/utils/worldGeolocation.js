import { eastNorthToLatLng, latLngToEastNorth } from "./localTangentPlane.js";

const DEG = Math.PI / 180;

// Geolocation of the 3D world frame of a project (project.geolocation):
//   { lat, lng, northYawDeg }
// - lat / lng: WGS84 position of the world point (x = 0, z = 0).
// - northYawDeg: rotation around world +Y (same sense as a base map's
//   `angleDeg` and the user frame's `yawDeg`) that turns world -Z onto the
//   true north and world +X onto the east. A north-up image laid flat has
//   therefore angleDeg = northYawDeg.

export function normalizeDeg(deg) {
  const d = (Number(deg) || 0) % 360;
  return d < 0 ? d + 360 : d;
}

export function isValidGeolocation(geolocation) {
  return (
    Boolean(geolocation) &&
    Number.isFinite(geolocation.lat) &&
    Number.isFinite(geolocation.lng) &&
    Number.isFinite(geolocation.northYawDeg)
  );
}

/** World horizontal offset { x, z } (metres) → { east, north }. */
export function worldToEastNorth(northYawDeg, { x, z }) {
  const t = northYawDeg * DEG;
  return {
    east: x * Math.cos(t) - z * Math.sin(t),
    north: -x * Math.sin(t) - z * Math.cos(t),
  };
}

/** { east, north } (metres) → world horizontal offset { x, z }. */
export function eastNorthToWorld(northYawDeg, { east, north }) {
  const t = northYawDeg * DEG;
  return {
    x: east * Math.cos(t) - north * Math.sin(t),
    z: -east * Math.sin(t) - north * Math.cos(t),
  };
}

/** World point { x, z } → { lat, lng }. */
export function worldToLatLng(geolocation, point) {
  return eastNorthToLatLng(
    geolocation,
    worldToEastNorth(geolocation.northYawDeg, point)
  );
}

/** { lat, lng } → world point { x, z }. */
export function latLngToWorld(geolocation, latLng) {
  return eastNorthToWorld(
    geolocation.northYawDeg,
    latLngToEastNorth(geolocation, latLng)
  );
}

/**
 * World geolocation such that the world point `point` ({ x, z }) sits at
 * `latLng`, for a given north direction.
 */
export function getWorldGeolocationFromAnchor({ point, latLng, northYawDeg }) {
  const yaw = normalizeDeg(northYawDeg);
  const origin = eastNorthToLatLng(
    latLng,
    worldToEastNorth(yaw, { x: -point.x, z: -point.z })
  );
  return { lat: origin.lat, lng: origin.lng, northYawDeg: yaw };
}
