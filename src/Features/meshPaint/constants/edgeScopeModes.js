// Edge scope shared by the « Pinceau » (edge mode) and the « Offset »
// command (mapEditor.edgeScopeMode, ToggleEdgeScope): what ONE click on an
// edge covers.
//
// - SEGMENT: the clicked straight edge only;
// - CONTINUOUS: the edges that logically continue it — the whole loop
//   (outer contour or hole) of a flat surface, the whole polyline; on a 3D
//   mesh, the curve its neighbors make while they turn by less than the
//   « Sélection de face » angle;
// - ANNOTATION: every edge of the annotation.
export const EDGE_SCOPE_MODES = {
  SEGMENT: "SEGMENT",
  CONTINUOUS: "CONTINUOUS",
  ANNOTATION: "ANNOTATION",
};

export const DEFAULT_EDGE_SCOPE_MODE = EDGE_SCOPE_MODES.CONTINUOUS;

export function normalizeEdgeScopeMode(value) {
  return Object.values(EDGE_SCOPE_MODES).includes(value)
    ? value
    : DEFAULT_EDGE_SCOPE_MODE;
}
