// « Offset » command (OFFSET) — Features/offset.

// mapEditor.enabledDrawingMode while the command is armed (2D and 3D
// editors). Kept in its own module (no import) so the editors / helper
// selectors can read it without pulling the command.
export const OFFSET_MODE = "OFFSET";

// What the offset of a picked line becomes.
// - NEW_POLYLINE: a standalone copy (the line of a POLYLINE);
// - INNER_LINE: the line of a surface offset toward its matter — the offset
//   line becomes inner lines of the surface (edges of its mesh);
// - CONTOUR_REPLACE: the line of a surface offset toward the void — the
//   offset line becomes the contour (or the opening), the former line stays
//   as inner lines.
export const OFFSET_KINDS = {
  NEW_POLYLINE: "NEW_POLYLINE",
  INNER_LINE: "INNER_LINE",
  CONTOUR_REPLACE: "CONTOUR_REPLACE",
};

// Loop of the picked line.
export const OFFSET_SOURCES = {
  LINE: "LINE",
  CONTOUR: "CONTOUR",
  CUT: "CUT",
  // an inner line of a surface (annotation.innerLines)
  INNER: "INNER",
};

export const OFFSET_REFUSALS = {
  TOO_LARGE: "TOO_LARGE",
  NO_GEOMETRY: "NO_GEOMETRY",
  OUTSIDE: "OUTSIDE",
};

// Hover / preview color (same fluo green as the 2D brush hover).
export const OFFSET_COLOR = "#76ff03";

// Screen distance under which a segment is picked (2D).
export const OFFSET_PICK_PX = 8;
