import { nanoid } from "@reduxjs/toolkit";

// « Dupliquer » on a read-only footprint (constants/foreignFootprint.js): the
// copy is a real annotation of the DISPLAYED base map, built from the
// footprint's geometry (already in that base map's pixels). This turns the
// pseudo annotation into a plain clone source:
//   - the footprint markers and the fields describing the original are
//     removed (persisted, they would freeze the copy as a read-only
//     projection);
//   - the fields holding db.points refs of the original's own base map are
//     dropped — the copy is the contour and its holes;
//   - every point ref gets a temporary id, so duplicateAnnotationPoints mints
//     a db.points row for it (footprint points carry inline pixels only).
// The caller must always mint new points (never « keep the original ones »).
//
// Returns the annotation itself when it is not a footprint.

const FOOTPRINT_KEYS = [
  "isForeignFootprint",
  "isRevolutionFootprint",
  "isOverlayFootprint",
  "renderedByOverlay",
  "foreignAnnotationId",
  "foreignBaseMapId",
  "foreignBaseMapName",
  "foreignAltitude",
  "foreignHostAnnotationId",
  "revolutionAxisId",
  "revolutionAxisLabel",
  // refs / payloads expressed in the original's base map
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
  "isMesh3d",
];

// Display style imposed on the synthesized footprints (dashed, light fill):
// not a property of the original.
const IMPOSED_STYLE_KEYS = ["fillOpacity", "strokeType"];

export function ensurePointRefIds(refs) {
  if (!Array.isArray(refs)) return refs;
  return refs.map((ref) =>
    ref && ref.id == null ? { ...ref, id: nanoid() } : ref
  );
}

export default function prepareFootprintCloneSource(annotation, { baseMapId }) {
  if (!annotation?.isForeignFootprint) return annotation;
  const source = { ...annotation };
  // An overlaid annotation (drawn by the overlay layer) keeps its own style.
  if (!annotation.renderedByOverlay) {
    for (const key of IMPOSED_STYLE_KEYS) delete source[key];
  }
  for (const key of FOOTPRINT_KEYS) delete source[key];
  if (baseMapId) source.baseMapId = baseMapId;
  source.points = ensurePointRefIds(annotation.points);
  source.cuts = (annotation.cuts ?? []).map((cut) =>
    cut?.points ? { ...cut, points: ensurePointRefIds(cut.points) } : cut
  );
  return source;
}
