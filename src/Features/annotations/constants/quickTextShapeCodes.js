import { resolveDrawingShape } from "./drawingShapeConfig";

// Shape codes of the « Saisie rapide » tab of the « Nouveau gabarit » dialog:
// one line of text = one template, `- (CODE) label`.
//
// - overrides: props set on top of the shape defaults (getDefaultsForShape).
// - colorFields: props that receive the colour picked for the line; the first
//   one is the main colour of the template (the one read back).
export const QUICK_TEXT_SHAPE_CODES = {
  L: {
    label: "Ligne",
    drawingShape: "POLYLINE",
    mainQtyKey: "L",
    colorFields: ["strokeColor"],
  },
  S: {
    label: "Surface",
    drawingShape: "POLYGON",
    mainQtyKey: "S",
    colorFields: ["fillColor", "strokeColor"],
  },
  R: {
    label: "Rectangle",
    drawingShape: "RECTANGLE",
    mainQtyKey: "S",
    colorFields: ["fillColor", "strokeColor"],
  },
  PR: {
    label: "Point rectangulaire",
    drawingShape: "POINT",
    mainQtyKey: "U",
    overrides: { variant: "SQUARE" },
    colorFields: ["fillColor"],
  },
  PC: {
    label: "Point circulaire",
    drawingShape: "POINT",
    mainQtyKey: "U",
    overrides: { variant: "CIRCLE" },
    colorFields: ["fillColor"],
  },
  // « Bande »: a line template whose default tool draws a strip. The strip
  // width is the stroke width (same values as the library templates).
  B: {
    label: "Bande",
    drawingShape: "POLYLINE",
    mainQtyKey: "L",
    overrides: {
      defaultTool: "STRIP",
      strokeWidth: 50,
      strokeWidthUnit: "CM",
      strokeOpacity: 0.85,
    },
    colorFields: ["strokeColor"],
  },
};

// Code shown for an existing template whose shape has no quick code (marker,
// label, cote…): its label, group and position stay editable, not its colour.
export const QUICK_TEXT_OTHER_CODE = "*";

const STRIP_TOOLS = ["STRIP", "STRIP_SEGMENT"];

export function getQuickTextCodeForTemplate(template) {
  const shape = resolveDrawingShape(template);
  if (shape === "POLYLINE")
    return STRIP_TOOLS.includes(template?.defaultTool) ? "B" : "L";
  if (shape === "POLYGON") return "S";
  if (shape === "RECTANGLE") return "R";
  if (shape === "POINT") return template?.variant === "SQUARE" ? "PR" : "PC";
  return QUICK_TEXT_OTHER_CODE;
}

// Main colour of an existing template, null when its shape has no quick code.
export function getQuickTextColorForTemplate(template) {
  const config = QUICK_TEXT_SHAPE_CODES[getQuickTextCodeForTemplate(template)];
  if (!config) return null;
  return template?.[config.colorFields[0]] ?? null;
}
