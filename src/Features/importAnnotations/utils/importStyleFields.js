import sanitizeFillPattern from "Features/fillPatterns/utils/sanitizeFillPattern";

// Style fields copied from an imported template onto each imported annotation,
// so both the paste ghost and the placed annotation render correctly even
// before the (newly created) template is resolved by the render layer.
//
// This allowlist only serves the "inline JSON" format (hand-drawing / AI
// prompts), whose templates carry a hand-picked subset of style keys. The
// "dump" format (Copy annotations data) goes the other way round: it ships
// full DB rows and is scrubbed with a denylist in normalizeAnnotationsDumpJson.
export const STYLE_FIELDS = [
  // 3D (metres): extrusion height and lift above the plan; the per-vertex
  // offsetTop / offsetBottom live on the point refs (buildImportData)
  "height",
  "offsetZ",
  // exterior-side flag (guides, COTE:EXT classification)
  "isExt",
  "hideSlope",
  "slopeFontSize",
  "fillColor",
  "fillOpacity",
  "fillType",
  // « Motif » (fillType PATTERN): { key, name, lines } in the PAT model +
  // scale. The pattern is sanitized by pickStyle.
  "fillPattern",
  "fillPatternScale",
  "strokeColor",
  "strokeOpacity",
  "strokeWidth",
  "strokeWidthUnit",
  "strokeType",
  // STRIP (band width is carried by strokeWidth/strokeWidthUnit)
  "stripOrientation",
  "dashLength",
  "dashGap",
  // STRIP support symbol { style, outward } / POINT "Terminaison"
  // { enabled, style }
  "band",
  "termination",
  // COTE / RULER
  "unit",
  "decimals",
  "fontSize",
  "showUnitLabel",
  "extensionOffset",
  "extensionOffsetUnit",
  "showTotalCote",
  "showRulerLabel",
  "showValueCard",
  "coteStyle",
  // label leader stub
  "labelStubLength",
  "labelStubMode",
  "labelFontSize",
  // CIRCULATION
  "arrowStep",
  "arrowRight",
  "arrowLeft",
  "arrowLength",
  "arrowWidthRatio",
  "arrowOpacity",
  // POINT (dot variant and size)
  "variant",
  "size",
  "sizeUnit",
  // FREE_TEXT
  "hasBackground",
  "textColor",
  "borderColor",
  "fontFamily",
  "pageFormat",
  "fontWeight",
  "fontItalic",
  "fontUnderline",
  "textAlign",
  "hasBorder",
  "hasPadding",
  "hasConnector",
  // IMAGE manual display number
  "imageNumber",
];

// Fields an annotation inherits from its template ROW at creation when the
// payload sets none — the same seed as a hand-drawn annotation
// (getNewAnnotationPropsFromAnnotationTemplate ALWAYS_COPY_KEYS): an unlocked
// field has no template fallback at read time, so the row must carry it.
export const TEMPLATE_INHERITED_FIELDS = ["height", "offsetZ", "isExt"];

export function pickInherited(templateRow) {
  const out = {};
  for (const key of TEMPLATE_INHERITED_FIELDS) {
    if (templateRow?.[key] !== undefined && templateRow[key] !== null)
      out[key] = templateRow[key];
  }
  return out;
}

export function pickStyle(obj) {
  const out = {};
  for (const key of STYLE_FIELDS) {
    if (obj?.[key] !== undefined && obj[key] !== null) out[key] = obj[key];
  }
  // Free-form JSON (hand-written / AI): keep only a drawable pattern.
  if (out.fillPattern !== undefined) {
    const fillPattern = sanitizeFillPattern(out.fillPattern);
    if (fillPattern) out.fillPattern = fillPattern;
    else delete out.fillPattern;
  }
  return out;
}
