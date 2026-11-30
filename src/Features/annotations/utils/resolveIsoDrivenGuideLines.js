import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import { getValidInnerLines } from "Features/innerLines/utils/getInnerLineEdges";

const ARC_SAMPLES = 16; // same sampling as getGuideLineRampSampler

// ISO-DRIVEN guide lines ("Ajouter une pente" on a polygon with isoHeight
// edges): a slope line hangs on the isoHeight edges it starts from / ends on.
//
//   guideLine: { points, slopePct, isoStart?: { pointIds: [idA, idB] },
//                isoEnd?: { pointIds: [idA, idB] } }
//
// An iso edge is an isoHeight segment of the contour or an isoHeight inner
// line; its height is the STORED offsetTop of its ends (meters). The slope of
// the line is not a stored truth: it is derived here, at resolve time, from
// the two iso heights and the line length — editing an iso height or moving
// a vertex updates the slopes by itself.

// Order-independent key of an iso edge.
export function getIsoEdgeKey(idA, idB) {
  return idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
}

// The iso edges of a polygon: Map<key, { pointIds: [idA, idB], height }>.
//   - points: contour refs [{id, type?, offsetTop?}] (isoHeightSegmentsIdx
//     indexes this array; a segment touching an arc control point is skipped)
//   - innerPoints / innerLines: as stored on the annotation
export function collectIsoEdges({
  points,
  innerPoints,
  innerLines,
  isoHeightSegmentsIdx,
}) {
  const out = new Map();
  const pts = Array.isArray(points) ? points : [];
  const n = pts.length;
  const heightOf = (p) => Number(p?.offsetTop) || 0;

  for (const idx of isoHeightSegmentsIdx || []) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= n) continue;
    const a = pts[idx];
    const b = pts[(idx + 1) % n];
    if (!a?.id || !b?.id || a.id === b.id) continue;
    if (a.type === "circle" || b.type === "circle") continue;
    out.set(getIsoEdgeKey(a.id, b.id), {
      pointIds: [a.id, b.id],
      height: heightOf(a),
    });
  }

  const byId = new Map();
  for (const p of pts) if (p?.id) byId.set(p.id, p);
  for (const p of innerPoints || []) {
    if (p?.id && !byId.has(p.id)) byId.set(p.id, p);
  }
  for (const line of getValidInnerLines({ points, innerPoints, innerLines })) {
    if (!line.isoHeight) continue;
    const idA = line.points[0].pointId;
    const idB = line.points[1].pointId;
    out.set(getIsoEdgeKey(idA, idB), {
      pointIds: [idA, idB],
      height: heightOf(byId.get(idA)),
    });
  }
  return out;
}

// Horizontal length (same unit as the points) of a guide line, arcs expanded
// — the length the ramp sampler measures.
export function getGuideLineLength(points) {
  const pts = Array.isArray(points) ? points : [];
  if (pts.length < 2) return 0;
  const polyline = expandArcsInPath(pts, ARC_SAMPLES, false).filter(
    (p) => typeof p?.x === "number" && typeof p?.y === "number"
  );
  let length = 0;
  for (let i = 0; i < polyline.length - 1; i++) {
    length += Math.hypot(
      polyline[i + 1].x - polyline[i].x,
      polyline[i + 1].y - polyline[i].y
    );
  }
  return length;
}

const refKey = (ref) => {
  const [a, b] = ref?.pointIds || [];
  return a && b ? getIsoEdgeKey(a, b) : null;
};

// Slope (%) of a FREE line (hanging on its start iso only): it carries on the
// slope of the constrained line sharing that iso, in its own direction.
// `lines`: [{ slopePct, startKey, endKey }]. null without such a neighbour.
export function getInheritedSlopePct(startKey, lines) {
  for (const line of lines) {
    if (!line?.startKey || !line?.endKey) continue;
    if (!Number.isFinite(line.slopePct)) continue;
    // The neighbour arrives on the iso: same direction, same slope.
    if (line.endKey === startKey) return line.slopePct;
    // The neighbour leaves from the iso: we walk the other way.
    if (line.startKey === startKey) return -line.slopePct;
  }
  return null;
}

// Resolves the iso-driven guide lines of a polygon (pixel space).
//   - guideLines: resolved [{ points: [{x, y, type?}], slopePct, isoStart?,
//     isoEnd? }]
//   - points / innerPoints: resolved refs carrying the STORED offsetTop (call
//     this BEFORE the ramp overwrites them)
//   - innerLines, isoHeightSegmentsIdx: of the annotation
//   - meterByPx: scale of the base map
//
// Returns the guide lines, each line hanging on at least one live iso edge
// completed with:
//   - slopePct: derived from the two iso heights (both ends) or inherited
//     from the neighbour line (one end);
//   - startHeight: absolute height (m) at the first point of the line;
//   - isIsoDriven: true (both ends) / isSlopeInherited: true (free line
//     following its neighbour).
// A ref whose iso edge is gone (point deleted, flag removed) is dropped from
// the resolved line, which falls back on its stored slopePct. The input array
// is returned as is when no line is iso-driven.
export default function resolveIsoDrivenGuideLines({
  guideLines,
  points,
  innerPoints,
  innerLines,
  isoHeightSegmentsIdx,
  meterByPx,
}) {
  if (!Array.isArray(guideLines) || guideLines.length === 0) return guideLines;
  if (!guideLines.some((g) => g?.isoStart || g?.isoEnd)) return guideLines;
  if (!(meterByPx > 0)) return guideLines;

  const isoEdges = collectIsoEdges({
    points,
    innerPoints,
    innerLines,
    isoHeightSegmentsIdx,
  });

  // Pass 1: lines hanging on two iso edges.
  const items = guideLines.map((g) => {
    const startKey = refKey(g?.isoStart);
    const endKey = refKey(g?.isoEnd);
    const start = startKey ? isoEdges.get(startKey) : null;
    const end = endKey ? isoEdges.get(endKey) : null;
    const lengthM = getGuideLineLength(g?.points) * meterByPx;
    const item = {
      g,
      start,
      end,
      lengthM,
      startKey: start ? startKey : null,
      endKey: end ? endKey : null,
      slopePct: Number(g?.slopePct) || 0,
    };
    if (start && end && lengthM > 1e-9) {
      item.slopePct = ((end.height - start.height) / lengthM) * 100;
    }
    return item;
  });

  // Pass 2: output (free lines inherit from the constrained ones).
  return items.map((item) => {
    const { g, start, end, lengthM } = item;
    if (!start && !end) {
      if (!g?.isoStart && !g?.isoEnd) return g;
      const rest = { ...g };
      delete rest.isoStart;
      delete rest.isoEnd;
      return rest;
    }
    const next = { ...g };
    if (!start) delete next.isoStart;
    if (!end) delete next.isoEnd;

    if (start && end) {
      next.slopePct = item.slopePct;
      next.startHeight = start.height;
      next.isIsoDriven = true;
      return next;
    }
    if (start) {
      const inherited = getInheritedSlopePct(item.startKey, items);
      if (inherited != null) {
        next.slopePct = inherited;
        next.isSlopeInherited = true;
      }
      next.startHeight = start.height;
      return next;
    }
    // Only the end iso is left: the stored slope arrives on its height.
    next.startHeight = end.height - (lengthM * item.slopePct) / 100;
    return next;
  });
}
