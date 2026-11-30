import { getPolygonMainAxis } from "Features/geometry/utils/getPolygonMainAxisPolyline";
import partitionPolygonByInnerGraph from "Features/geometry/utils/partitionPolygonByInnerGraph";

import {
  collectIsoEdges,
  getGuideLineLength,
  getInheritedSlopePct,
  getIsoEdgeKey,
} from "./resolveIsoDrivenGuideLines";

// "Ajouter une pente" on a POLYGON carrying isoHeight edges (isoHeight
// segments of the contour and / or isoHeight inner lines): one slope line per
// stretch between two iso edges.
//
//   1. the isoHeight INNER lines split the polygon into faces (stretches);
//   2. each face gets its main axis, imposed to start / end at the middle of
//      its iso edges and to leave / reach them orthogonally — the slope line
//      runs "in the middle" of the stretch;
//   3. a face between two iso edges: the slope follows from the two heights
//      (line oriented from the low iso to the high one);
//      a face with a single iso edge (free stretch): the line leaves from the
//      iso and carries on the slope of the neighbour stretch (`defaultSlopePct`
//      without neighbour).
//
// Inputs (pixel space, resolved):
//   - points: contour [{id, x, y, type?, offsetTop}] — offsetTop must be the
//     STORED height (not a ramp-derived one); isoHeightSegmentsIdx indexes it
//   - cuts: [{points}] holes
//   - innerPoints: [{id, x, y, offsetTop}] ; innerLines: as stored
//   - meterByPx: scale of the base map
//
// Returns:
//   - null when the polygon has no iso edge (caller keeps the plain command);
//   - [{ axis: [{x, y, type}], slopePct, isoStart: {pointIds},
//        isoEnd?: {pointIds} }] — may be empty when no stretch reaches an iso.
export default function buildIsoSlopeGuideLines({
  points,
  cuts,
  innerPoints,
  innerLines,
  isoHeightSegmentsIdx,
  meterByPx,
  defaultSlopePct = 10,
}) {
  if (!(meterByPx > 0)) return null;
  const isoEdges = collectIsoEdges({
    points,
    innerPoints,
    innerLines,
    isoHeightSegmentsIdx,
  });
  if (isoEdges.size === 0) return null;

  const hasXY = (p) => typeof p?.x === "number" && typeof p?.y === "number";
  const contour = (points || []).filter(hasXY);
  if (contour.length < 3) return [];

  // --- faces: the polygon split by its isoHeight inner lines ---------------
  const contourIds = new Set(contour.map((p) => p.id));
  const innerIsoEdges = [...isoEdges.values()]
    .map((iso) => iso.pointIds)
    .filter(([a, b]) => !isContourSegment(contour, contourIds, a, b));
  let faces = [contour];
  if (innerIsoEdges.length > 0) {
    const part = partitionPolygonByInnerGraph({
      contour,
      innerPoints: (innerPoints || []).filter(hasXY),
      edges: innerIsoEdges,
    });
    if (part?.faces?.length) faces = part.faces;
  }

  // --- one line per face ---------------------------------------------------
  const lines = [];
  for (const ring of faces) {
    const caps = [];
    const seen = new Set();
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (!a?.id || !b?.id) continue;
      const key = getIsoEdgeKey(a.id, b.id);
      const iso = isoEdges.get(key);
      // A bridge edge is walked twice by its face: one cap is enough.
      if (!iso || seen.has(key)) continue;
      seen.add(key);
      caps.push({ a, b, key, iso });
    }
    if (caps.length === 0) continue;

    const faceCuts =
      faces.length === 1
        ? cuts || []
        : (cuts || []).filter((cut) => {
            const first = (cut?.points || []).find(hasXY);
            return first && pointInRing(first, ring);
          });
    const axis = getPolygonMainAxis(ring, {
      cuts: faceCuts,
      capSegments: caps,
    });
    if (!axis) continue;

    let axisPoints = axis.points;
    let start = axis.startCapIndex != null ? caps[axis.startCapIndex] : null;
    let end = axis.endCapIndex != null ? caps[axis.endCapIndex] : null;
    if (!start && !end) continue;
    // A line starts on an iso; between two, it climbs.
    if (!start || (end && start.iso.height > end.iso.height)) {
      axisPoints = [...axisPoints].reverse();
      [start, end] = [end, start];
    }

    const lengthM = getGuideLineLength(axisPoints) * meterByPx;
    if (!(lengthM > 1e-9)) continue;
    lines.push({
      axis: axisPoints,
      startKey: start.key,
      endKey: end ? end.key : null,
      isoStart: { pointIds: [...start.iso.pointIds] },
      isoEnd: end ? { pointIds: [...end.iso.pointIds] } : null,
      startHeight: start.iso.height,
      slopePct: end
        ? ((end.iso.height - start.iso.height) / lengthM) * 100
        : null,
    });
  }

  // --- free stretches carry on their neighbour's slope ---------------------
  for (const line of lines) {
    if (line.endKey) continue;
    const inherited = getInheritedSlopePct(line.startKey, lines);
    line.slopePct = inherited ?? defaultSlopePct;
  }

  // Constrained lines first, low to high (the fallback ramp order).
  lines.sort((u, v) => {
    if (Boolean(u.endKey) !== Boolean(v.endKey)) return u.endKey ? -1 : 1;
    return u.startHeight - v.startHeight;
  });

  return lines.map((line) => ({
    axis: line.axis,
    slopePct: line.slopePct,
    isoStart: line.isoStart,
    ...(line.isoEnd ? { isoEnd: line.isoEnd } : {}),
  }));
}

// True when [idA, idB] are two consecutive vertices of the contour.
function isContourSegment(contour, contourIds, idA, idB) {
  if (!contourIds.has(idA) || !contourIds.has(idB)) return false;
  const n = contour.length;
  for (let i = 0; i < n; i++) {
    const a = contour[i].id;
    const b = contour[(i + 1) % n].id;
    if ((a === idA && b === idB) || (a === idB && b === idA)) return true;
  }
  return false;
}

function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}
