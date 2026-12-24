// Fill patterns ("motifs") of surface annotations — see
// docs/annotations/FILL_PATTERNS.md.
//
// A pattern is stored in the AutoCAD PAT model: a list of line families
// { angle, x, y, dx, dy, dashes } (Y-up, angle in degrees CCW, dx / dy in the
// frame of the line, dashes > 0 = stroke, < 0 = gap, 0 = dot). That is the
// definition a DXF / DWG HATCH carries, so what is drawn is what is exported.
//
// Pattern units are millimetres ON THE SHEET (print zone of the base map, A4
// otherwise): a pattern keeps the same look whatever the scale of the plan.
// annotation.fillPatternScale multiplies it.

// fillType of an annotation / template filled with a pattern. The pattern
// itself is embedded next to it (fillPattern) — never a reference to a
// library, so a row renders the same on every device.
export const FILL_TYPE_PATTERN = "PATTERN";

export const DEFAULT_FILL_PATTERN_SCALE = 1;

// 1 pattern unit (mm) in page points.
export const PATTERN_UNIT_PT = 72 / 25.4;

// Pen width of the pattern lines, in mm on the sheet (not scaled by
// fillPatternScale).
export const PATTERN_LINE_WIDTH_MM = 0.25;

// Limits applied to every pattern entering the app (file import, AI / JSON
// import): keeps the SVG defs and the DXF definition small.
export const MAX_PATTERN_LINES = 120;
export const MAX_PATTERN_DASHES = 24;
export const MAX_IMPORTED_PATTERNS = 300;
