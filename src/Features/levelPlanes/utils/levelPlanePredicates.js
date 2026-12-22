import theme from "Styles/theme";

import getPolygonSlope from "Features/annotations/utils/getPolygonSlope";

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
// It is drawn in the 2D editor or in the 3D one (a face parallel to a base
// map, or tilted: per-vertex heights instead of guide lines).
//
// Kept a POLYGON (not a type of its own) so the drawing tools, the vertex
// editing, the guide lines and the 3D rendering work unchanged.

export const LEVEL_PLANE_KIND_SURFACE = "SURFACE";
export const LEVEL_PLANE_KIND_UNDERSIDE = "UNDERSIDE";

// Both kinds are drawn hatched in the secondary color, each one leaning its
// own way: a SURFACE « \ » (HATCHING_LEFT), an UNDERSIDE « / » (HATCHING).
export const LEVEL_PLANE_COLOR = theme.palette.secondary.main;

export const LEVEL_PLANE_KINDS = [
  {
    key: LEVEL_PLANE_KIND_SURFACE,
    label: "Surface",
    fillType: "HATCHING_LEFT",
  },
  { key: LEVEL_PLANE_KIND_UNDERSIDE, label: "Sous-face", fillType: "HATCHING" },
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

// Style of a level plane of that kind (the plan must stay readable under
// the hatching: see-through).
export function getLevelPlaneStyle(kind) {
  const { fillType } = getLevelPlaneKindConfig(kind);
  return {
    fillColor: LEVEL_PLANE_COLOR,
    strokeColor: LEVEL_PLANE_COLOR,
    fillType,
    fillOpacity: 0.4,
  };
}

/** Height of a level plane above the base map plane, in meters. */
export function getLevelPlaneHeight(annotation) {
  const value = Number(annotation?.offsetZ);
  return Number.isFinite(value) ? value : 0;
}

// Slope (%) of a RESOLVED level plane (points in px): its first sloped guide
// line, else the slope of its per-vertex heights (a plane drawn tilted in the
// 3D editor carries them in `offsetBottom`), else 0.
export function getLevelPlaneSlopePct(annotation, meterByPx) {
  const guideLine = (annotation?.guideLines ?? []).find(
    (g) => g?.points?.length >= 2 && g?.slopePct && !g?.isStairs
  );
  if (guideLine) return Math.abs(Number(guideLine.slopePct)) || 0;
  const slope = getPolygonSlope({
    points: (annotation?.points ?? []).map((p) => ({
      x: p?.x,
      y: p?.y,
      offsetTop: (Number(p?.offsetTop) || 0) + (Number(p?.offsetBottom) || 0),
    })),
    meterByPx,
  });
  return slope?.slopePct ?? 0;
}
