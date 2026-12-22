// Level planes ("plans de niveau").
//
// A level plane is a templateless POLYGON row of db.annotations flagged
// `isLevelPlane` (scope-level: baseMapId + scopeId, no listing). It is drawn
// with the regular surface tools and carries:
// - `levelPlaneKind`: SURFACE (top face of a floor — the walls stand on it)
//   or UNDERSIDE ("sous-face", bottom face of a slab — the walls stop under
//   it);
// - `offsetZ`: its height above the base map plane, in meters;
// - `guideLines` (slopePct): its slope, like any sloped surface.
//
// « Caler les murs » (computeWallsLevelFit) sets the foot of the walls on the
// SURFACE planes and their head on the UNDERSIDE planes.
//
// Kept a POLYGON (not a type of its own) so the drawing tools, the vertex
// editing, the guide lines and the 3D rendering work unchanged.

export const LEVEL_PLANE_KIND_SURFACE = "SURFACE";
export const LEVEL_PLANE_KIND_UNDERSIDE = "UNDERSIDE";

export const LEVEL_PLANE_KINDS = [
  { key: LEVEL_PLANE_KIND_SURFACE, label: "Surface", color: "#2e7d32" },
  { key: LEVEL_PLANE_KIND_UNDERSIDE, label: "Sous-face", color: "#6a1b9a" },
];

export const LEVEL_PLANE_LABEL = "Plan de niveau";

// Drawing shape whose pipeline (tools, snaps, closing) a level plane rides.
export const LEVEL_PLANE_DRAWING_SHAPE = "POLYGON";

// Key of the per-template session maps (selectedToolKeyByTemplateId,
// draftPropsByTemplateId) of a level plane draft: its own last-used tool and
// props, apart from the « Surface » ones. Mirrored in
// templatelessAnnotations.getDraftSessionKey (that file is import-free).
export const LEVEL_PLANE_SESSION_KEY = "DRAW:LEVEL_PLANE";

export function isLevelPlane(annotation) {
  return Boolean(annotation?.isLevelPlane) && annotation?.type === "POLYGON";
}

export function isLevelPlaneDraft(draft) {
  return Boolean(draft?.isLevelPlane);
}

export function getLevelPlaneKind(annotation) {
  return annotation?.levelPlaneKind === LEVEL_PLANE_KIND_UNDERSIDE
    ? LEVEL_PLANE_KIND_UNDERSIDE
    : LEVEL_PLANE_KIND_SURFACE;
}

export function getLevelPlaneKindConfig(kind) {
  return LEVEL_PLANE_KINDS.find((k) => k.key === kind) ?? LEVEL_PLANE_KINDS[0];
}

// Style of a level plane of that kind: a see-through sheet in its kind color.
export function getLevelPlaneStyle(kind) {
  const { color } = getLevelPlaneKindConfig(kind);
  return { fillColor: color, strokeColor: color, fillOpacity: 0.25 };
}

/** Height of a level plane above the base map plane, in meters. */
export function getLevelPlaneHeight(annotation) {
  const value = Number(annotation?.offsetZ);
  return Number.isFinite(value) ? value : 0;
}

// Slope (%) of a level plane: its first sloped guide line, else 0.
export function getLevelPlaneSlopePct(annotation) {
  const guideLine = (annotation?.guideLines ?? []).find(
    (g) => g?.points?.length >= 2 && g?.slopePct && !g?.isStairs
  );
  return guideLine ? Number(guideLine.slopePct) || 0 : 0;
}
