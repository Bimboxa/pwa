import buildHostPartsModel from "../../hostParts/utils/buildHostPartsModel.js";

// Hosts of a "Lien par partie" picked in the 2D editor: a flat POLYGON (its
// zones and segments, Features/hostParts) or a POLYLINE (its segments only).
//
// Pure module (node --test friendly): keep the imports relative with .js.

// Raw Dexie row or resolved annotation.
export function isLinkHostAnnotation(annotation) {
  return (
    Boolean(annotation) &&
    !annotation.deletedAt &&
    (annotation.type === "POLYGON" || annotation.type === "POLYLINE") &&
    !annotation.isMesh3d
  );
}

// Displayed host the 2D link brush can pick a part of (resolved annotation):
// like isVisibleFlatPolygon, polylines included.
export function isVisibleLinkHost(annotation) {
  return (
    isLinkHostAnnotation(annotation) &&
    !annotation.hidden &&
    !annotation.isForeignFootprint &&
    !annotation.isMeshCell &&
    !annotation._layerStacked
  );
}

// Model of a host, the input of indexHostParts / getPolygonSegments
// (buildHostPartsModel's form). A POLYLINE is its vertices as the `contour`,
// flagged `isPolyline` (no zone) and `isOpen` (no closing edge, unless the
// polyline is closed — closeLine).
// annotation / positions: as buildHostPartsModel. Null: not a host.
export default function buildLinkHostModel(annotation, positions = null) {
  if (annotation?.type !== "POLYLINE")
    return buildHostPartsModel(annotation, positions);
  const contour = (annotation.points ?? [])
    .map((ref) => {
      if (!ref?.id) return null;
      const pos = positions ? positions.get(ref.id) : ref;
      if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return null;
      const point = { id: ref.id, x: pos.x, y: pos.y };
      // "circle": the through point of an arc (arcSampling.js)
      if (ref.type) point.type = ref.type;
      return point;
    })
    .filter(Boolean);
  if (contour.length < 2) return null;
  return {
    contour,
    cuts: [],
    innerPoints: [],
    lines: [],
    isPolyline: true,
    isOpen: !annotation.closeLine || contour.length < 3,
  };
}
