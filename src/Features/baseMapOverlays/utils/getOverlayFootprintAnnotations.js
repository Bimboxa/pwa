import { OVERLAY_FOOTPRINT_ID_PREFIX } from "../../annotations/constants/foreignFootprint.js";

// Read-only "overlay::" pseudo annotations of the PARALLEL base maps whose
// annotations are overlaid on the main one (badge of the base maps list):
// each selectable overlaid annotation, re-expressed in the HOST pixel frame
// through the overlay matrix (source px -> host px).
//
// They are what makes an overlaid annotation selectable from the main base
// map: the overlay layer keeps drawing the real annotation (in its own
// frame, `renderedByOverlay` — the editor's static layer skips these rows),
// its node carries the prefixed id, and the editor resolves that id to the
// row built here (selection outline, toolbar, « Dupliquer » onto the main
// base map). The prefixed id matches no row of db.annotations: no write can
// reach the original (see constants/foreignFootprint.js).
//
// Point refs lose their `id`: the rows are snap candidates, and a snapped
// vertex must mint a point of the main base map, never reuse a db.points row
// of the source one (normalized against another image).
//
// Pure: node-testable.

const SELECTABLE_TYPES = new Set(["POLYLINE", "POLYGON", "STRIP"]);

const EMPTY = [];

// Fields that hold db.points refs in the SOURCE frame, or 3D payloads built
// in it: dropped — the pseudo annotation is its contour and its holes.
const DROPPED_KEYS = [
  "innerPoints",
  "innerLines",
  "innerLineFaces",
  "guideLines",
  "isoHeightLines",
  "profileLines",
  "layoutLines",
  "heightCuts",
  "heightCutFaces",
  "mesh3d",
  "mesh3dSource",
  "mesh3dPlanIsSegment",
  "subtractionTargetIds",
  "subtractionTargets",
  "_foreignSubtractionTargets",
  "_foreignSubtractionFootprints",
  "_blockCuttersByTargetId",
  "_blockCuttersKey",
  "_subtractionHoles",
];

function hasCoords(p) {
  return Number.isFinite(p?.x) && Number.isFinite(p?.y);
}

// Can this overlaid annotation be selected from the main base map?
export function isOverlayAnnotationSelectable(annotation) {
  if (!annotation || annotation.hidden || annotation.isForeignFootprint) {
    return false;
  }
  if (!SELECTABLE_TYPES.has(annotation.type)) return false;
  return (annotation.points ?? []).filter(hasCoords).length >= 2;
}

export function getOverlayFootprintId(annotationId) {
  return OVERLAY_FOOTPRINT_ID_PREFIX + annotationId;
}

function transformRefs(refs, matrix) {
  return (refs ?? []).filter(hasCoords).map((ref) => {
    const rest = { ...ref };
    delete rest.id;
    rest.x = matrix.a * ref.x + matrix.c * ref.y + matrix.e;
    rest.y = matrix.b * ref.x + matrix.d * ref.y + matrix.f;
    return rest;
  });
}

// One overlaid annotation -> its pseudo annotation in host px.
export function getOverlayFootprintAnnotation({
  annotation,
  matrix,
  sourceBaseMap,
  hostBaseMapId,
  sourceAltitude,
}) {
  const scale = matrix.scale || 1;
  const row = {
    ...annotation,
    id: getOverlayFootprintId(annotation.id),
    baseMapId: hostBaseMapId,
    points: transformRefs(annotation.points, matrix),
    cuts: (annotation.cuts ?? [])
      .filter((cut) => cut?.points?.length)
      .map((cut) => ({ ...cut, points: transformRefs(cut.points, matrix) })),
    // explicit: the selection outline closes a ring unless told otherwise
    closeLine: annotation.type === "POLYGON" || Boolean(annotation.closeLine),
    isForeignFootprint: true,
    isOverlayFootprint: true,
    renderedByOverlay: true,
    foreignAnnotationId: annotation.id,
    foreignBaseMapId: sourceBaseMap.id,
    foreignBaseMapName: sourceBaseMap.name ?? null,
    ...(Number.isFinite(sourceAltitude) && { foreignAltitude: sourceAltitude }),
    // a plain contour: neither a maille nor a 3D mesh here
    isMesh3d: false,
    isMeshCell: false,
    parentAnnotationId: null,
  };
  for (const key of DROPPED_KEYS) delete row[key];
  // Sizes stored in px follow the change of scale (a POLYGON stroke is
  // cosmetic: left alone).
  if (scale !== 1) {
    if (
      annotation.type !== "POLYGON" &&
      annotation.strokeWidthUnit !== "CM" &&
      Number.isFinite(annotation.strokeWidth)
    ) {
      row.strokeWidth = annotation.strokeWidth * scale;
    }
    if (Number.isFinite(annotation.stripWidthPx)) {
      row.stripWidthPx = annotation.stripWidthPx * scale;
    }
  }
  return row;
}

// overlays: entries of useBaseMapOverlays ({ baseMap, matrix, annotations }).
// getSourceAltitude(baseMap): world altitude of a HORIZONTAL source plane
// (the readers placing the footprint in height: elevation view), optional.
export default function getOverlayFootprintAnnotations({
  overlays,
  hostBaseMapId,
  getSourceAltitude,
}) {
  if (!overlays?.length || !hostBaseMapId) return EMPTY;
  const result = [];
  for (const overlay of overlays) {
    if (!overlay?.matrix || !overlay.annotations?.length) continue;
    const sourceAltitude = getSourceAltitude?.(overlay.baseMap);
    for (const annotation of overlay.annotations) {
      if (!isOverlayAnnotationSelectable(annotation)) continue;
      result.push(
        getOverlayFootprintAnnotation({
          annotation,
          matrix: overlay.matrix,
          sourceBaseMap: overlay.baseMap,
          hostBaseMapId,
          sourceAltitude,
        })
      );
    }
  }
  return result.length > 0 ? result : EMPTY;
}
