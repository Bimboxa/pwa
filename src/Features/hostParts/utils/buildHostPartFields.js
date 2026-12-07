import {
  HOST_PART_KIND_SEGMENT,
  HOST_PART_KIND_ZONE,
} from "../constants/hostPartConstants.js";

const round = (value) => Math.round(value * 1e7) / 1e7;
const pair = (p) => [round(p.x), round(p.y)];
const toRef = (p) => (p.type ? { id: p.id, type: p.type } : { id: p.id });

// Geometry fields of the annotation painted on a part of its host — the
// SHARED point refs of the part plus its `hostPart` descriptor (see
// constants/hostPartConstants.js). `part` comes from a model in NORMALIZED
// coordinates: the snapshot it carries is stored as is.
//
//   zone (computePolygonZones)    → { points, cuts, hostPart }
//   segment (getPolygonSegments)  → { points, hostPart }
//
// `reversed` keeps a segment child in its own direction (band side).
export function buildZoneFields(zone) {
  return {
    points: zone.ring.map(toRef),
    cuts: zone.holes.map((hole) => ({ points: hole.map(toRef) })),
    hostPart: {
      kind: HOST_PART_KIND_ZONE,
      vertexIds: zone.vertexIds,
      seed: pair(zone.seed),
      ring: zone.ring.map(pair),
    },
  };
}

export function buildSegmentFields(segment, reversed = false) {
  const startPointId = reversed ? segment.endPointId : segment.startPointId;
  const endPointId = reversed ? segment.startPointId : segment.endPointId;
  const hostPart = {
    kind: HOST_PART_KIND_SEGMENT,
    source: segment.source,
    startPointId,
    endPointId,
    a: pair(reversed ? segment.b : segment.a),
    b: pair(reversed ? segment.a : segment.b),
  };
  if (segment.innerLineId) hostPart.innerLineId = segment.innerLineId;
  return {
    points: [{ id: startPointId }, { id: endPointId }],
    hostPart,
  };
}

// Key of point refs (ids + arc flags), to compare refs with the stored ones.
export function getRefsKey(refs) {
  return (refs ?? [])
    .map((ref) => `${ref?.id ?? ""}${ref?.type ? `:${ref.type}` : ""}`)
    .join(";");
}

export function getCutsKey(cuts) {
  return (cuts ?? []).map((cut) => getRefsKey(cut?.points)).join("/");
}
