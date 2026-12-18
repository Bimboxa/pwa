// Face scope of the « Pinceau » in facet mode (3D,
// mapEditor.meshBrushFaceScopeMode, ToggleFaceScope): what ONE click on a
// face covers.
//
// - FACET: the planar facet under the cursor only, bounded by the edges
//   drawn on the face — its coplanar neighbors are left alone;
// - SURFACE: the smooth surface around it — the neighboring facets folding
//   by less than the « Sélection de face » angle (coplanar facets split by
//   an edge, a curved wall, a lathe);
// - ANNOTATION: every face of the annotation.
export const FACE_SCOPE_MODES = {
  FACET: "FACET",
  SURFACE: "SURFACE",
  ANNOTATION: "ANNOTATION",
};

export const DEFAULT_FACE_SCOPE_MODE = FACE_SCOPE_MODES.SURFACE;

export const FACE_SCOPE_CYCLE = [
  FACE_SCOPE_MODES.FACET,
  FACE_SCOPE_MODES.SURFACE,
  FACE_SCOPE_MODES.ANNOTATION,
];

export function normalizeFaceScopeMode(value) {
  return Object.values(FACE_SCOPE_MODES).includes(value)
    ? value
    : DEFAULT_FACE_SCOPE_MODE;
}
