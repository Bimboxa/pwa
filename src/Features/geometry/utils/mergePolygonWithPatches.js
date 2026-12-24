// Union of one polygon (outer ring + holes) with "patch" rings lying in its
// holes, in its notches or against its contour — the polygon as if the patches
// were part of it.
//
// A patch is rarely drawn exactly on the polygon: a gap up to `tolPx` between
// a patch edge and a polygon edge running along it is bridged (filled), with
// no vertex moved — the merged contour keeps the drawn coordinates on both
// sides of the gap.
//
// Rings are open arrays of {x, y} (px), any winding. Arcs must be tessellated
// by the caller. Pure (no React / Redux), node-testable.

import polygonClipping from "polygon-clipping";

// Bridges overshoot both sides of the gap by this much, so that the union
// only meets proper crossings (no nearly coincident edges).
const BRIDGE_OVERLAP_PX = 1e-3;
// |sin| of the angle under which two edges still run "along" each other.
const PARALLEL_SIN_MAX = 0.05;
// Output cleanup: duplicate / collinear vertex tolerance.
const CLEAN_EPS_PX = 1e-2;
// A result ring is an input ring when area and centroid match within this.
const MATCH_EPS_PX = 1e-3;

function toClosedRing(points) {
  const ring = points.map((p) => [p.x, p.y]);
  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

// Area (absolute) and centroid of a closed [x, y][] ring.
function ringMetrics(ring) {
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  let perimeter = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    const cross = x1 * y2 - x2 * y1;
    a2 += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
    perimeter += Math.hypot(x2 - x1, y2 - y1);
  }
  if (Math.abs(a2) < 1e-12) return { area: 0, cx: 0, cy: 0, perimeter };
  return {
    area: Math.abs(a2) / 2,
    cx: cx / (3 * a2),
    cy: cy / (3 * a2),
    perimeter,
  };
}

function isInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function isInMultiPolygon(x, y, multiPolygon) {
  return multiPolygon.some(
    (polygon) =>
      isInRing(x, y, polygon[0]) &&
      !polygon.slice(1).some((hole) => isInRing(x, y, hole))
  );
}

// Open {x, y}[] ring of a closed [x, y][] ring, without duplicate, collinear
// or spike vertices.
function cleanRing(ring) {
  let pts = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 3; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const cur = pts[i];
      const next = pts[(i + 1) % pts.length];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy);
      const isDuplicate =
        Math.hypot(cur.x - prev.x, cur.y - prev.y) < CLEAN_EPS_PX;
      const offLine =
        len < CLEAN_EPS_PX
          ? 0 // prev ≈ next: `cur` is the tip of a spike
          : Math.abs((cur.x - prev.x) * dy - (cur.y - prev.y) * dx) / len;
      if (isDuplicate || offLine < CLEAN_EPS_PX) {
        pts.splice(i, 1);
        i--;
        changed = true;
      }
    }
  }
  return pts;
}

/**
 * Quads filling the gaps (≤ tolPx) between the patch edges and the polygon
 * edges running along them, where that gap is not already covered.
 */
function buildBridges(patches, hostRings, covered, tolPx) {
  const bridges = [];
  for (const patch of patches) {
    for (let i = 0; i < patch.length; i++) {
      const a = patch[i];
      const b = patch[(i + 1) % patch.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1e-9) continue;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;

      for (const ring of hostRings) {
        for (let j = 0; j < ring.length; j++) {
          const c = ring[j];
          const d = ring[(j + 1) % ring.length];
          const hostLen = Math.hypot(d.x - c.x, d.y - c.y);
          if (hostLen < 1e-9) continue;
          const vx = (d.x - c.x) / hostLen;
          const vy = (d.y - c.y) / hostLen;
          if (Math.abs(ux * vy - uy * vx) > PARALLEL_SIN_MAX) continue;

          // overlap of the host edge on the patch edge (abscissa along a→b)
          const tc = (c.x - a.x) * ux + (c.y - a.y) * uy;
          const td = (d.x - a.x) * ux + (d.y - a.y) * uy;
          const t0 = Math.max(0, Math.min(tc, td));
          const t1 = Math.min(len, Math.max(tc, td));
          if (t1 - t0 < 1e-6) continue;

          // feet of the overlap ends on the host line
          const foot = (t) => {
            const px = a.x + t * ux;
            const py = a.y + t * uy;
            const s = (px - c.x) * vx + (py - c.y) * vy;
            return { px, py, fx: c.x + s * vx, fy: c.y + s * vy };
          };
          const f0 = foot(t0);
          const f1 = foot(t1);
          const d0 = Math.hypot(f0.fx - f0.px, f0.fy - f0.py);
          const d1 = Math.hypot(f1.fx - f1.px, f1.fy - f1.py);
          const gap = Math.max(d0, d1);
          if (gap > tolPx || gap < 1e-9) continue;

          // gap already inside the union (polygon material): nothing to fill
          const mx = (f0.px + f1.px + f0.fx + f1.fx) / 4;
          const my = (f0.py + f1.py + f0.fy + f1.fy) / 4;
          if (isInMultiPolygon(mx, my, covered)) continue;

          // direction patch → host, from the wider end
          const wide = d0 >= d1 ? f0 : f1;
          const nx = (wide.fx - wide.px) / gap;
          const ny = (wide.fy - wide.py) / gap;
          const o = BRIDGE_OVERLAP_PX;
          bridges.push([
            [
              [f0.px - nx * o, f0.py - ny * o],
              [f1.px - nx * o, f1.py - ny * o],
              [f1.fx + nx * o, f1.fy + ny * o],
              [f0.fx + nx * o, f0.fy + ny * o],
              [f0.px - nx * o, f0.py - ny * o],
            ],
          ]);
        }
      }
    }
  }
  return bridges;
}

/**
 * @param {Object} args
 * @param {Array<{x:number,y:number}>} args.outer - polygon contour.
 * @param {Array<Array<{x:number,y:number}>>} [args.holes] - polygon holes.
 * @param {Array<Array<{x:number,y:number}>>} args.patches - rings to merge in.
 * @param {number} args.tolPx - widest gap bridged between a patch and the polygon.
 * @returns {{
 *   outer: Array<{x:number,y:number}>,
 *   outerChanged: boolean,
 *   holes: Array<{points: Array<{x:number,y:number}>, sourceIndex: number|null}>,
 * }|null} the merged polygon (`sourceIndex` = index of the input hole a result
 *   hole is identical to, null for a new / reshaped one), or null when there
 *   is nothing to merge or the union fails.
 */
export default function mergePolygonWithPatches({
  outer,
  holes = [],
  patches,
  tolPx,
}) {
  const validPatches = (patches ?? []).filter((r) => r?.length >= 3);
  if (!(outer?.length >= 3) || validPatches.length === 0) return null;
  const validHoles = holes.map((h) => (h?.length >= 3 ? h : null));

  const hostGeom = [
    [toClosedRing(outer), ...validHoles.filter(Boolean).map(toClosedRing)],
  ];
  const patchGeoms = validPatches.map((r) => [[toClosedRing(r)]]);

  let merged;
  try {
    merged = polygonClipping.union(hostGeom, ...patchGeoms);
    const bridges = buildBridges(
      validPatches,
      [outer, ...validHoles.filter(Boolean)],
      merged,
      tolPx
    );
    if (bridges.length > 0) {
      merged = polygonClipping.union(merged, ...bridges);
    }
  } catch (e) {
    console.warn("[mergePolygonWithPatches] union failed", e);
    return null;
  }
  if (!merged?.length) return null;

  // the polygon itself: the largest piece (a patch left apart is ignored)
  let main = merged[0];
  let mainArea = ringMetrics(main[0]).area;
  for (const polygon of merged.slice(1)) {
    const area = ringMetrics(polygon[0]).area;
    if (area > mainArea) {
      main = polygon;
      mainArea = area;
    }
  }

  const outerIn = ringMetrics(toClosedRing(outer));
  const outerOut = ringMetrics(main[0]);
  const outerChanged =
    Math.abs(outerOut.area - outerIn.area) > MATCH_EPS_PX * outerIn.perimeter ||
    Math.abs(outerOut.perimeter - outerIn.perimeter) > MATCH_EPS_PX;

  const holesIn = validHoles.map((h) =>
    h ? ringMetrics(toClosedRing(h)) : null
  );
  const resultHoles = [];
  for (const ring of main.slice(1)) {
    const m = ringMetrics(ring);
    const sourceIndex = holesIn.findIndex(
      (h) =>
        h &&
        Math.abs(h.area - m.area) <= MATCH_EPS_PX * h.perimeter &&
        Math.hypot(h.cx - m.cx, h.cy - m.cy) <= MATCH_EPS_PX
    );
    if (sourceIndex >= 0) {
      resultHoles.push({ points: holes[sourceIndex], sourceIndex });
      continue;
    }
    // leftover of a gap: thinner than the tolerance → filled
    if (m.perimeter > 0 && (2 * m.area) / m.perimeter < tolPx) continue;
    const points = cleanRing(ring);
    if (points.length >= 3) resultHoles.push({ points, sourceIndex: null });
  }

  return {
    outer: outerChanged ? cleanRing(main[0]) : outer,
    outerChanged,
    holes: resultHoles,
  };
}
