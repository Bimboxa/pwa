import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Quaternion,
  Vector3,
} from "three";
import {
  ADDITION,
  Brush,
  Evaluator,
  HOLLOW_INTERSECTION,
  HOLLOW_SUBTRACTION,
  INTERSECTION,
  SUBTRACTION,
} from "three-bvh-csg";

// The two booleans of « Couper »: a host solid (or sheet) split by a closed
// brush into what lies INSIDE the brush and what lies OUTSIDE of it. Nothing
// is removed: inside + outside = the host. Only three + three-bvh-csg, so it
// runs in node tests.

// Strip everything but position / normal and clear draw groups so Brush gets
// a clean triangle soup. Mutates + returns the geometry.
export function sanitizeGeometry(geometry) {
  if (!geometry) return null;
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "position" && name !== "normal") {
      geometry.deleteAttribute(name);
    }
  }
  geometry.clearGroups?.();
  return geometry;
}

// The half-space on the +normal side of `plane`, as a closed box brush large
// enough to swallow a host of bounding sphere { center, radius } (world, m).
// plane: { normal (unit), constant } with dot(normal, p) === constant.
export function buildHalfSpaceGeometry(plane, { center, radius }) {
  const normal = new Vector3(plane.normal.x, plane.normal.y, plane.normal.z);
  const c = new Vector3(center.x, center.y, center.z);
  const distance = normal.dot(c) - plane.constant;
  // The plane crosses the host: |distance| <= radius.
  const size = 4 * (radius + Math.abs(distance)) + 2;
  const onPlane = c.clone().addScaledVector(normal, -distance);

  const geometry = new BoxGeometry(size, size, size);
  geometry.applyQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal)
  );
  const boxCenter = onPlane.addScaledVector(normal, size / 2);
  geometry.translate(boxCenter.x, boxCenter.y, boxCenter.z);
  return sanitizeGeometry(geometry);
}

// Removes the zero-thickness membranes of a solid soup: two triangles on the
// same three vertices facing opposite ways (the floor of an inner zone dug
// down to the bottom of its prism lies on the bottom cap). They bound no
// volume, and the ray-parity classification of three-bvh-csg goes wrong
// across them — the pieces of a cut then no longer add up to the host.
// Returns a NEW non-indexed geometry (position + normal), or the given one
// when it holds no membrane.
export function dropZeroThicknessMembranes(geometry, tolerance = 1e-4) {
  const source = geometry?.index ? geometry.toNonIndexed() : geometry;
  const position = source?.getAttribute?.("position");
  if (!position) return geometry;
  const array = position.array;
  const triCount = Math.floor(position.count / 3);
  const q = (value) => Math.round(value / tolerance);

  const byKey = new Map();
  for (let t = 0; t < triCount; t++) {
    const o = 9 * t;
    const corners = [0, 3, 6].map(
      (k) => `${q(array[o + k])},${q(array[o + k + 1])},${q(array[o + k + 2])}`
    );
    const ux = array[o + 3] - array[o];
    const uy = array[o + 4] - array[o + 1];
    const uz = array[o + 5] - array[o + 2];
    const vx = array[o + 6] - array[o];
    const vy = array[o + 7] - array[o + 1];
    const vz = array[o + 8] - array[o + 2];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const key = corners.sort().join("|");
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ t, normal });
  }

  const dropped = new Set();
  for (const group of byKey.values()) {
    const pending = [];
    for (const entry of group) {
      const match = pending.findIndex(
        (other) =>
          other.normal[0] * entry.normal[0] +
            other.normal[1] * entry.normal[1] +
            other.normal[2] * entry.normal[2] <
          0
      );
      if (match >= 0) {
        dropped.add(entry.t);
        dropped.add(pending[match].t);
        pending.splice(match, 1);
      } else {
        pending.push(entry);
      }
    }
  }
  if (dropped.size === 0) {
    if (source !== geometry) source.dispose();
    return geometry;
  }

  const kept = new Float32Array(9 * (triCount - dropped.size));
  let offset = 0;
  for (let t = 0; t < triCount; t++) {
    if (dropped.has(t)) continue;
    kept.set(array.subarray(9 * t, 9 * t + 9), offset);
    offset += 9;
  }
  if (source !== geometry) source.dispose();
  const result = new BufferGeometry();
  result.setAttribute("position", new BufferAttribute(kept, 3));
  result.computeVertexNormals();
  return result;
}

// Cleans the float32 noise of a boolean result, in place: the vertices the
// evaluator computed on the cut (a few 1e-5 m off the plane, and off each
// other) are put back ON `plane` when one is given, then the vertices closer
// than `tolerance` are given the SAME position. Without it the face mesh
// built from the soup keeps twin vertices along the cut and never reads as
// closed (its weld is a plain grid rounding).
export function weldSoupPositions(geometry, { plane, tolerance = 1e-4 } = {}) {
  const position = geometry?.getAttribute?.("position");
  if (!position) return geometry;
  const array = position.array;

  if (plane?.normal) {
    const { normal, constant } = plane;
    for (let i = 0; i + 2 < array.length; i += 3) {
      const d =
        normal.x * array[i] +
        normal.y * array[i + 1] +
        normal.z * array[i + 2] -
        constant;
      if (Math.abs(d) > tolerance) continue;
      array[i] -= d * normal.x;
      array[i + 1] -= d * normal.y;
      array[i + 2] -= d * normal.z;
    }
  }

  // Spatial hash: a vertex takes the position of the first one seen within
  // `tolerance`, searched in its cell and the 26 around it.
  const cells = new Map();
  const toleranceSq = tolerance * tolerance;
  const cellOf = (value) => Math.floor(value / tolerance);
  for (let i = 0; i + 2 < array.length; i += 3) {
    const x = array[i];
    const y = array[i + 1];
    const z = array[i + 2];
    const cx = cellOf(x);
    const cy = cellOf(y);
    const cz = cellOf(z);
    let found = null;
    for (let dx = -1; dx <= 1 && !found; dx++) {
      for (let dy = -1; dy <= 1 && !found; dy++) {
        for (let dz = -1; dz <= 1 && !found; dz++) {
          const bucket = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!bucket) continue;
          found =
            bucket.find(
              (p) =>
                (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 <= toleranceSq
            ) ?? null;
        }
      }
    }
    if (found) {
      array[i] = found.x;
      array[i + 1] = found.y;
      array[i + 2] = found.z;
      continue;
    }
    const key = `${cx},${cy},${cz}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ x, y, z });
  }
  position.needsUpdate = true;
  return geometry;
}

/**
 * @param {import("three").BufferGeometry} hostGeometry WORLD-space soup of
 *   the host (position + normal), left untouched.
 * @param {Array<import("three").BufferGeometry>} brushGeometries WORLD-space
 *   closed volumes; several are united first.
 * @param {Object} [options]
 * @param {boolean} [options.hollow] the host is an open sheet: clip-only
 *   booleans, no cap faces.
 * @returns {{inside: import("three").BufferGeometry, outside: import("three").BufferGeometry} | null}
 *   WORLD-space results (the caller disposes them), null when the booleans
 *   could not be evaluated.
 */
export default function splitSolidByBrush(
  hostGeometry,
  brushGeometries,
  { hollow = false } = {}
) {
  const geometries = (brushGeometries ?? []).filter(Boolean);
  if (!hostGeometry || geometries.length === 0) return null;

  const evaluator = new Evaluator();
  evaluator.attributes = ["position", "normal"];
  evaluator.useGroups = false;

  const hostBrush = new Brush(hostGeometry);
  hostBrush.updateMatrixWorld();

  let cutter = null;
  for (const geometry of geometries) {
    const brush = new Brush(geometry);
    brush.updateMatrixWorld();
    cutter = cutter ? evaluator.evaluate(cutter, brush, ADDITION) : brush;
  }

  const inside = evaluator.evaluate(
    hostBrush,
    cutter,
    hollow ? HOLLOW_INTERSECTION : INTERSECTION
  );
  const outside = evaluator.evaluate(
    hostBrush,
    cutter,
    hollow ? HOLLOW_SUBTRACTION : SUBTRACTION
  );
  if (!inside?.geometry || !outside?.geometry) return null;
  return { inside: inside.geometry, outside: outside.geometry };
}
