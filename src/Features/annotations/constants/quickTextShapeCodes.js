import { resolveDrawingShape } from "./drawingShapeConfig";

// Shape codes of the « Saisie rapide » tab of the « Nouveau gabarit » dialog:
// one line of text = one template, `- (CODE) label`.
//
// - overrides: props set on top of the shape defaults (getDefaultsForShape).
// - colorFields: props that receive the colour picked for the line; the first
//   one is the main colour of the template (the one read back).
// - toolKeys: default drawing tools offered by the toggle facing the line
//   (none = no toggle); defaultToolKey is the one of a line left untouched.
//
// L and B share their tools: picking a strip tool on a `(L)` line turns it
// into a `(B)` line, and back (getQuickTextCodeForTool).
const STRIP_TOOLS = ["STRIP", "STRIP_SEGMENT"];
const LINE_TOOLS = ["POLYLINE_CLICK", ...STRIP_TOOLS];
const SURFACE_TOOLS = [
  "POLYGON_CLICK",
  "POLYGON_RECTANGLE",
  "POLYGON_CIRCLE_RADIUS",
];

export const QUICK_TEXT_SHAPE_CODES = {
  L: {
    label: "Ligne",
    drawingShape: "POLYLINE",
    mainQtyKey: "L",
    colorFields: ["strokeColor"],
    toolKeys: LINE_TOOLS,
    defaultToolKey: "POLYLINE_CLICK",
  },
  S: {
    label: "Surface",
    drawingShape: "POLYGON",
    mainQtyKey: "S",
    colorFields: ["fillColor", "strokeColor"],
    toolKeys: SURFACE_TOOLS,
    defaultToolKey: "POLYGON_CLICK",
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
    toolKeys: LINE_TOOLS,
    defaultToolKey: "STRIP",
  },
};

// Code shown for an existing template whose shape has no quick code (marker,
// label, cote…): its label, group and position stay editable, not its colour.
export const QUICK_TEXT_OTHER_CODE = "*";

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

// Code of a line once `toolKey` is its default tool: a line is `(B)` with a
// strip tool, `(L)` otherwise; the other codes do not depend on the tool.
export function getQuickTextCodeForTool(code, toolKey) {
  if (code !== "L" && code !== "B") return code;
  return STRIP_TOOLS.includes(toolKey) ? "B" : "L";
}

// Default tool of a line of the text, null when its code offers no choice.
// - existing template (`template`): the tool picked on the line, else its own
//   (which may be none of the offered ones, e.g. « Surface au clic »);
// - new template (`code`): the tool picked on the line as long as it matches
//   the code typed, else the default tool of the code.
export function resolveQuickTextLineTool({ code, template, pickedTool }) {
  if (template) {
    const config =
      QUICK_TEXT_SHAPE_CODES[getQuickTextCodeForTemplate(template)];
    if (!config?.toolKeys) return null;
    return pickedTool ?? template.defaultTool ?? config.defaultToolKey;
  }
  const config = QUICK_TEXT_SHAPE_CODES[code];
  if (!config?.toolKeys) return null;
  const matchesCode =
    config.toolKeys.includes(pickedTool) &&
    getQuickTextCodeForTool(code, pickedTool) === code;
  return matchesCode ? pickedTool : config.defaultToolKey;
}

// Tools offered on a line (same rules), null when there is no choice.
export function getQuickTextLineToolKeys({ code, template }) {
  const _code = template ? getQuickTextCodeForTemplate(template) : code;
  return QUICK_TEXT_SHAPE_CODES[_code]?.toolKeys ?? null;
}
