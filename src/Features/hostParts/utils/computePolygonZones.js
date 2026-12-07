import partitionPolygonIntoZones from "../../geometry/utils/partitionPolygonIntoZones.js";
import { getInteriorPoint } from "../../heightCuts/utils/computeHeightFaces.js";

import { signedArea } from "./hostPartGeometry.js";

// Inner ZONES of a POLYGON: the faces delimited by its contour, its openings
// (cuts) and its inner lines — what the 2D brush pinches in « Partie » mode
// (see ../README.md).
//
// `model` = buildHostPartsModel(...) — any 2D frame (pixels for the hover,
// normalized db.points coordinates for the sync):
//   contour: [{id, x, y, type?}], cuts: [[{id, x, y, type?}]],
//   innerPoints: [{id, x, y}], lines: [{id, a, b}] (ids of the two ends).
//
// The zone geometry is the shared one (geometry/utils/
// partitionPolygonIntoZones — also behind the inner zones of
// innerLines/utils/computeInnerLineZones): openings are limits like the
// lines, faces only separated by an auxiliary edge are merged, the faces that
// are an opening are dropped, a floating opening is a hole of its zone.
//
// Returns [{ key, vertexIds, ring, holes, seed, area, valid }]:
//   ring / holes: [{id, x, y, type?}] rings of the model's vertices;
//   seed: a point strictly inside the zone; area: in units²;
//   valid: false when a vertex has no id (two lines crossing without a
//     shared point) — such a zone cannot be stored as shared point refs.
// A polygon the partition cannot split is ONE zone: its contour and cuts.
export default function computePolygonZones(model) {
  const contour = model?.contour ?? [];
  if (contour.length < 3) return [];
  const cuts = (model.cuts ?? []).filter((cut) => cut.length >= 3);

  const zones = partitionPolygonIntoZones({
    contour,
    cuts,
    innerPoints: model.innerPoints ?? [],
    edges: (model.lines ?? []).map((line) => [line.a, line.b]),
  });
  if (!zones?.length) return [makeZone(contour, cuts)];
  return zones.map((zone) => makeZone(zone.ring, zone.holes, zone.seed));
}

// Key of a set of vertex ids, whatever their order / starting point.
export function getZoneKey(vertexIds) {
  return [...new Set(vertexIds ?? [])].sort().join("|");
}

function makeZone(ring, holes, knownSeed = null) {
  const seed = knownSeed ?? getInteriorPoint(ring, holes);
  let area = Math.abs(signedArea(ring));
  for (const hole of holes) area -= Math.abs(signedArea(hole));
  const vertexIds = ring.map((p) => p.id);
  const valid =
    vertexIds.every((id) => id != null) &&
    holes.every((hole) => hole.every((p) => p.id != null));
  return {
    key: valid ? getZoneKey(vertexIds) : null,
    vertexIds,
    ring,
    holes,
    seed: { x: seed.x, y: seed.y },
    area: Math.max(0, area),
    valid,
  };
}
