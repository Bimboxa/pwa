// « Dessin libre » drawing tools (POLYLINE / POLYGON groups, 2D editor): a
// click starts the trace, the mouse draws it (no button held), a second
// click ends and commits it — InteractionLayer freehand gesture. The commit
// turns the trace into a clean shape (utils/fitFreehandShape.js), the one
// picked in the drawing helper (SectionFreehandOptions, F cycles).

export const POLYLINE_FREEHAND_MODE = "POLYLINE_FREEHAND";
export const POLYGON_FREEHAND_MODE = "POLYGON_FREEHAND";

const FREEHAND_DRAWING_MODES = [POLYLINE_FREEHAND_MODE, POLYGON_FREEHAND_MODE];

export function isFreehandDrawingMode(mode) {
  return FREEHAND_DRAWING_MODES.includes(mode);
}

// Shapes the trace can be converted to at the commit, in the order of the
// helper buttons. No shape (null): the trace is kept as drawn, only thinned.
export const FREEHAND_SHAPES = ["SQUARE", "CIRCLE", "RECTANGLE", "POLYLINE"];

// Next shape of the F cycle: each shape in turn, then none.
export function getNextFreehandShape(shape) {
  const index = FREEHAND_SHAPES.indexOf(shape);
  if (index === -1) return FREEHAND_SHAPES[0];
  return FREEHAND_SHAPES[index + 1] ?? null;
}
