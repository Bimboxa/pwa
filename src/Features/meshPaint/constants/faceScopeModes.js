// Face scope of the « Pinceau » in facet mode (3D,
// mapEditor.meshBrushFaceScopeMode, ToggleFaceScope): what ONE click on a
// face covers.
//
// - FACET (« surface isolée »): the surface under the cursor up to the
//   edges ADDED on it. An added edge is one between two coplanar facets (a
//   split drawn on a face, a break point): never a facet seam of a curved
//   surface. The surface still grows across the seams folding by less than
//   the « Sélection de face » angle, so a curved wall cut by a line gives
//   the whole curved piece on one side of it, not one facet strip;
// - SURFACE: the smooth surface around it, added edges crossed too (the
//   whole curved wall, the whole flat face);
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
