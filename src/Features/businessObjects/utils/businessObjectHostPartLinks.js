import computePolygonZones from "../../hostParts/utils/computePolygonZones.js";
import getPolygonSegments, {
  getSegmentKey,
} from "../../hostParts/utils/getPolygonSegments.js";
import { circleFromThreePoints } from "../../geometry/utils/arcSampling.js";
import {
  buildSegmentFields,
  buildZoneFields,
} from "../../hostParts/utils/buildHostPartFields.js";
import { pointInZone } from "../../hostParts/utils/hostPartGeometry.js";
import {
  HOST_PART_KIND_SEGMENT,
  HOST_PART_KIND_ZONE,
} from "../../hostParts/constants/hostPartConstants.js";

// "Lien par partie" picked in the 2D editor (see businessObjectPartLinks.js
// for the rows and the rules): the part is a ZONE or a SEGMENT of a flat
// POLYGON, as the 2D brush of Features/hostParts defines them — the faces
// delimited by the contour, the openings and the inner lines; the edges of
// the contour, of the openings and the inner lines — or a SEGMENT of a
// POLYLINE (buildLinkHostModel).
//
// Unlike a 3D face, such a part has a STABLE identity: the ids of its points.
// The row carries it in `hostPart` — the hostParts descriptor + `key`
// (getZoneKey / getSegmentKey) — and is measured on the live geometry of its
// host: moving a vertex of the host updates the quantity, nothing to re-sync.
// When the key no longer exists on the host — a vertex inserted on the zone,
// or the point ids renewed by a Krto import — the part is found again from
// the descriptor's snapshot (normalized coordinates, like db.points): the
// zone holding its seed, the segment with the same ends. A part found by
// neither is listed as "à vérifier" and not counted.
//
// The row also stores a geometric snapshot in the db.meshPaints form
// (`geometry`, z = the host's offsetZ), so every consumer of the table reads
// a well-formed row; it is never used to measure nor to match the part.
//
// Pure module (node --test friendly): keep the imports relative with .js.

export const HOST_PART_LINK_PART_TYPE = {
  [HOST_PART_KIND_ZONE]: "FACE",
  [HOST_PART_KIND_SEGMENT]: "EDGE",
};

export function getHostPartKindOfPartType(partType) {
  return partType === "EDGE" ? HOST_PART_KIND_SEGMENT : HOST_PART_KIND_ZONE;
}

// The zones / segments of a host model (buildHostPartsModel), by key.
// => {zoneByKey: Map, segmentByKey: Map}
export function indexHostParts(model) {
  const zoneByKey = new Map();
  const segmentByKey = new Map();
  if (!model) return { zoneByKey, segmentByKey };
  // a POLYLINE host (buildLinkHostModel) has segments only
  if (!model.isPolyline)
    computePolygonZones(model).forEach((zone) => {
      if (zone.valid && zone.key) zoneByKey.set(zone.key, zone);
    });
  const arcByKey = getArcBySegmentKey(model);
  getPolygonSegments(model).forEach((segment) => {
    const arc = arcByKey.get(segment.key);
    segmentByKey.set(segment.key, arc ? { ...segment, arc } : segment);
  });
  return { zoneByKey, segmentByKey };
}

// The segments that are a piece of a circular arc: a square → circle → square
// run of a ring (arcSampling.js) is ONE arc through its three points, and
// each of its two segments one piece of it.
// => Map(segment key → {p0, p1, p2, piece: 0 | 1}) — piece 0: p0 → p1,
// piece 1: p1 → p2.
function getArcBySegmentKey(model) {
  const byKey = new Map();
  const isCircle = (p) => p?.type === "circle";
  const scan = (ring, isOpen) => {
    const n = ring.length;
    if (n < 3) return;
    const last = isOpen ? n - 2 : n;
    for (let i = 0; i < last; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % n];
      const p2 = ring[(i + 2) % n];
      if (isCircle(p0) || !isCircle(p1) || isCircle(p2)) continue;
      byKey.set(getSegmentKey(p0.id, p1.id), { p0, p1, p2, piece: 0 });
      byKey.set(getSegmentKey(p1.id, p2.id), { p0, p1, p2, piece: 1 });
    }
  };
  scan(model.contour ?? [], Boolean(model.isOpen));
  (model.cuts ?? []).forEach((cut) => scan(cut, false));
  return byKey;
}

// One piece of the arc through p0 → p1 → p2, in the frame `toFrame` maps the
// points to (METERS to measure — a circle of the plan is only a circle once
// scaled; the pixel frame to draw).
// => {r, sweep (rad, > 0), isCcw: the arc turns by increasing angles} | null
// on aligned points: the piece is straight.
function getArcPiece({ p0, p1, p2, piece }, toFrame = (p) => p) {
  const m0 = toFrame(p0);
  const m1 = toFrame(p1);
  const m2 = toFrame(p2);
  const circle = circleFromThreePoints(m0, m1, m2);
  if (!circle || !Number.isFinite(circle.r) || circle.r <= 0) return null;
  const TWO_PI = Math.PI * 2;
  const angle = (p) => Math.atan2(p.y - circle.center.y, p.x - circle.center.x);
  const turn = (from, to) => (((to - from) % TWO_PI) + TWO_PI) % TWO_PI;
  // counter-clockwise turns from p0; the arc runs p0 → p1 → p2
  const to1 = turn(angle(m0), angle(m1));
  const to2 = turn(angle(m0), angle(m2));
  const isCcw = to1 < to2;
  const sweep =
    piece === 0 ? (isCcw ? to1 : TWO_PI - to1) : isCcw ? to2 - to1 : to1 - to2;
  return { r: circle.r, sweep, isCcw };
}

// SVG path of a segment of an index in the PIXEL frame: a line, or its piece
// of arc.
export function getHostSegmentPathD(segment) {
  const { a, b, arc } = segment;
  const start = `M${a.x} ${a.y}`;
  const piece = arc ? getArcPiece(arc) : null;
  if (!piece) return `${start} L${b.x} ${b.y}`;
  // the piece runs from its first point: a segment stored the other way
  // round turns the other way
  const from = arc.piece === 0 ? arc.p0 : arc.p1;
  const isForward = segment.startPointId === from.id;
  // y points down on screen: increasing angles turn clockwise, SVG's sweep 1
  const sweepFlag = piece.isCcw === isForward ? 1 : 0;
  const largeArc = piece.sweep > Math.PI ? 1 : 0;
  return `${start} A${piece.r} ${piece.r} 0 ${largeArc} ${sweepFlag} ${b.x} ${b.y}`;
}

// Ends of a segment snapshot within this distance (normalized units) are
// the same point.
const SNAPSHOT_TOLERANCE = 1e-6;

const isPair = (p) =>
  Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const isNear = (p, pair) =>
  Math.hypot(p.x - pair[0], p.y - pair[1]) <= SNAPSHOT_TOLERANCE;

// The part a `hostPart` descriptor ({kind, key, …snapshot}) designates in an
// index.
// useSnapshot: when the key is unknown, look the part up from the
// descriptor's snapshot — only on an index in NORMALIZED coordinates (the
// frame of the snapshot).
// => {kind, zone} | {kind, segment} | null (the part is gone)
export function findHostPart(index, hostPart, { useSnapshot = false } = {}) {
  if (!index || !hostPart) return null;
  if (hostPart.kind === HOST_PART_KIND_SEGMENT) {
    let segment = hostPart.key ? index.segmentByKey.get(hostPart.key) : null;
    if (!segment && useSnapshot && isPair(hostPart.a) && isPair(hostPart.b)) {
      for (const candidate of index.segmentByKey.values()) {
        const same =
          (isNear(candidate.a, hostPart.a) &&
            isNear(candidate.b, hostPart.b)) ||
          (isNear(candidate.a, hostPart.b) && isNear(candidate.b, hostPart.a));
        if (same) {
          segment = candidate;
          break;
        }
      }
    }
    return segment ? { kind: HOST_PART_KIND_SEGMENT, segment } : null;
  }
  let zone = hostPart.key ? index.zoneByKey.get(hostPart.key) : null;
  if (!zone && useSnapshot && isPair(hostPart.seed)) {
    const seed = { x: hostPart.seed[0], y: hostPart.seed[1] };
    for (const candidate of index.zoneByKey.values()) {
      if (pointInZone(seed, candidate)) {
        zone = candidate;
        break;
      }
    }
  }
  return zone ? { kind: HOST_PART_KIND_ZONE, zone } : null;
}

// Current key of the part a descriptor designates on a NORMALIZED index
// (null: gone).
export function resolveHostPartKey(index, hostPart) {
  const found = findHostPart(index, hostPart, { useSnapshot: true });
  return found ? (found.zone ?? found.segment).key : null;
}

// Row fields of a part link picked in 2D. `part`: a zone / segment of a model
// in NORMALIZED coordinates (db.points); z: base-map-local altitude (m).
// => {partType, hostPart, geometry}
export function buildHostPartLinkFields({ kind, part, z = 0 }) {
  const altitude = Number.isFinite(z) ? z : 0;
  const toPoint = (p) => [p.x, p.y, altitude];
  if (kind === HOST_PART_KIND_SEGMENT) {
    return {
      partType: "EDGE",
      hostPart: { ...buildSegmentFields(part).hostPart, key: part.key },
      geometry: { points: [toPoint(part.a), toPoint(part.b)] },
    };
  }
  return {
    partType: "FACE",
    hostPart: { ...buildZoneFields(part).hostPart, key: part.key },
    geometry: {
      polygons: [
        {
          contour: part.ring.map(toPoint),
          holes: part.holes.map((hole) => hole.map(toPoint)),
        },
      ],
      normal: [0, 0, 1],
    },
  };
}

// Quantity of a part found on a model in NORMALIZED coordinates.
// metrics: {imageWidth, imageHeight, meterByPx} of the host's base map (null:
// no scale, the part is not counted).
// => {enabled, surface (m²), length (ml)}
export function measureHostPart(found, metrics) {
  const disabled = { enabled: false, surface: 0, length: 0 };
  if (!found || !metrics) return disabled;
  const sx = metrics.imageWidth * metrics.meterByPx;
  const sy = metrics.imageHeight * metrics.meterByPx;
  if (found.kind === HOST_PART_KIND_SEGMENT) {
    const { a, b, arc } = found.segment;
    // a piece of an arc is measured along the arc, never by its chord
    const piece = arc
      ? getArcPiece(arc, (p) => ({ x: p.x * sx, y: p.y * sy }))
      : null;
    const length = piece
      ? piece.r * piece.sweep
      : Math.hypot((b.x - a.x) * sx, (b.y - a.y) * sy);
    return Number.isFinite(length)
      ? { enabled: true, surface: 0, length }
      : disabled;
  }
  // an area scales by sx × sy whatever the shape
  const surface = found.zone.area * sx * sy;
  return Number.isFinite(surface)
    ? { enabled: true, surface, length: 0 }
    : disabled;
}

// The object's rows already linking that 2D part of the host. index: the
// NORMALIZED parts index of the host — a row whose key went stale is still
// matched through its snapshot (optional: by key alone without it).
export function findHostPartLinkMatches(
  rows,
  { hostAnnotationId, kind, key },
  index = null
) {
  return (rows ?? []).filter(
    (row) =>
      row.hostAnnotationId === hostAnnotationId &&
      row.hostPart?.kind === kind &&
      (index ? resolveHostPartKey(index, row.hostPart) : row.hostPart?.key) ===
        key
  );
}
