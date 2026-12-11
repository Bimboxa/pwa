// Surface of revolution of a polyline around an arbitrary axis, as a LOCAL
// mesh3d mesh ({ vertices: [{x, y, z}], faces: [{ loop, holes }] } — the
// input of writeMesh3dService). Pure, node-testable; any consistent 3D frame.
//
// - one face per (profile segment × angular step): a planar quad when the
//   segment lies in a plane through the axis (isosceles trapezoid), two
//   triangles otherwise (a skew segment sweeps a hyperboloid);
// - a profile point ON the axis is one single vertex (pole): its faces are
//   triangles, a segment lying on the axis gives no face;
// - a full turn (|angle| ≥ 360°) welds the last ring onto the first;
// - open shell: no cap, whatever the angle.

// Below this distance to the axis (metres) a point is a pole.
const AXIS_EPS = 1e-4;
// A quad further than this from its own plane (metres) is split.
const PLANAR_EPS = 1e-5;
const FULL_TURN_EPS_DEG = 1e-6;

export const REVOLVE_MAX_FACES = 8000;
const MIN_SEGMENTS = 4;

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const length = (a) => Math.sqrt(dot(a, a));

function normalize(a) {
  const l = length(a);
  return l > 1e-12 ? { x: a.x / l, y: a.y / l, z: a.z / l } : null;
}

// Rodrigues rotation of `point` around the axis (origin, unit dir).
function rotateAroundAxis(point, origin, dir, angleRad) {
  const v = sub(point, origin);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const k = dot(dir, v) * (1 - cos);
  const c = cross(dir, v);
  return {
    x: origin.x + v.x * cos + c.x * sin + dir.x * k,
    y: origin.y + v.y * cos + c.y * sin + dir.y * k,
    z: origin.z + v.z * cos + c.z * sin + dir.z * k,
  };
}

function distanceToAxis(point, origin, dir) {
  const v = sub(point, origin);
  const along = dot(dir, v);
  return length({
    x: v.x - dir.x * along,
    y: v.y - dir.y * along,
    z: v.z - dir.z * along,
  });
}

function isPlanarQuad(a, b, c, d) {
  const normal = normalize(cross(sub(b, a), sub(d, a)));
  if (!normal) return true;
  return Math.abs(dot(normal, sub(c, a))) < PLANAR_EPS;
}

// Angular steps of a sweep of `angleDeg`: the « segments per circle » setting
// scaled by the swept fraction, lowered so the surface stays under
// REVOLVE_MAX_FACES (the 3D renderer builds one mesh per face).
export function getRevolveSegments({
  angleDeg,
  segmentsPerCircle,
  profileSegmentCount,
}) {
  const fraction = Math.min(1, Math.abs(Number(angleDeg) || 0) / 360);
  let segments = Math.max(
    MIN_SEGMENTS,
    Math.round((Number(segmentsPerCircle) || 64) * fraction)
  );
  const count = Math.max(1, profileSegmentCount || 1);
  const cap = Math.floor(REVOLVE_MAX_FACES / count);
  if (segments > cap) segments = Math.max(MIN_SEGMENTS, cap);
  return segments;
}

// profile: ordered [{x, y, z}]; closed: the profile is a ring (its last
// point is joined to the first). axisOrigin / axisDir: a point and a
// direction (any length) of the axis. angleDeg: signed sweep, clamped to
// [-360, 360]. segments: angular steps.
// Returns { vertices, faces } or null when nothing can be built.
export default function buildRevolveMesh({
  profile,
  closed = false,
  axisOrigin,
  axisDir,
  angleDeg,
  segments,
}) {
  const dir = axisDir ? normalize(axisDir) : null;
  const angle = Math.max(-360, Math.min(360, Number(angleDeg) || 0));
  const steps = Math.floor(Number(segments) || 0);
  if (!dir || !axisOrigin || !angle || steps < 1) return null;
  if (!Array.isArray(profile) || profile.length < 2) return null;

  const isFull = Math.abs(angle) >= 360 - FULL_TURN_EPS_DEG;
  const ringCount = isFull ? steps : steps + 1;
  const stepRad = ((angle / steps) * Math.PI) / 180;

  const vertices = [];
  // indexAt[i][k]: vertex of profile point i on ring k
  const indexAt = profile.map((point) => {
    if (distanceToAxis(point, axisOrigin, dir) < AXIS_EPS) {
      vertices.push({ x: point.x, y: point.y, z: point.z });
      const index = vertices.length - 1;
      return () => index;
    }
    const first = vertices.length;
    for (let k = 0; k < ringCount; k += 1) {
      vertices.push(
        k === 0
          ? { x: point.x, y: point.y, z: point.z }
          : rotateAroundAxis(point, axisOrigin, dir, stepRad * k)
      );
    }
    return (k) => first + (k % ringCount);
  });

  const faces = [];
  const pushFace = (indices) => {
    const loop = [];
    for (const index of indices) {
      if (loop[loop.length - 1] !== index) loop.push(index);
    }
    if (loop.length > 1 && loop[0] === loop[loop.length - 1]) loop.pop();
    if (new Set(loop).size < 3) return;
    faces.push({ loop, holes: [] });
  };

  const segmentCount = closed ? profile.length : profile.length - 1;
  for (let i = 0; i < segmentCount; i += 1) {
    const j = (i + 1) % profile.length;
    for (let k = 0; k < steps; k += 1) {
      const a = indexAt[i](k);
      const b = indexAt[j](k);
      const c = indexAt[j](k + 1);
      const d = indexAt[i](k + 1);
      const distinct = new Set([a, b, c, d]).size;
      if (
        distinct < 4 ||
        isPlanarQuad(vertices[a], vertices[b], vertices[c], vertices[d])
      ) {
        pushFace([a, b, c, d]);
      } else {
        pushFace([a, b, c]);
        pushFace([a, c, d]);
      }
    }
  }

  if (!faces.length) return null;
  return { vertices, faces };
}
