// "Contenu SVG" of a POINT annotation template: an SVG pictogram (star,
// robot, any icon) drawn CENTRED inside the point's circle / square — the
// shape stays the coloured background.
//
// Stored as ONE object on the template, `svgIcon`:
// - content: string — the sanitized SVG markup (sanitizeSvgContent);
// - fileName: string — name of the dropped file (display only);
// - colorMode: "WHITE" | "BLACK" | "ORIGIN" — colour of the pictogram.
//
// Template-owned (no per-annotation value): always re-derived from the
// template at read time (getAnnotationPropsFromAnnotationTemplateProps).

export const SVG_ICON_COLOR_MODES = ["WHITE", "BLACK", "ORIGIN"];
export const DEFAULT_SVG_ICON_COLOR_MODE = "WHITE";

export const SVG_ICON_ANNOTATION_TYPES = ["POINT"];
export const SVG_ICON_DRAWING_SHAPES = ["POINT"];

// Side of the pictogram box / diameter (or side) of the point: the square
// inscribed in the circle is 0.707, a little less keeps a margin.
export const SVG_ICON_SIZE_RATIO = 0.64;

// Flat tint keeping the alpha of the drawing: RGB forced to 1 (white) or 0
// (black). Baked INSIDE the image so every renderer (SVG <image>, <img>,
// canvas drawImage for the 3D sprite) gets the same result without CSS.
const TINT_MATRIX = {
  WHITE: "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0",
  BLACK: "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
};

const dataUrlCache = new Map();
const CACHE_MAX = 200;

function parseSvgIcon(raw) {
  if (!raw || typeof raw.content !== "string" || !raw.content.trim()) {
    return null;
  }
  return {
    content: raw.content,
    fileName: typeof raw.fileName === "string" ? raw.fileName : null,
    colorMode: SVG_ICON_COLOR_MODES.includes(raw.colorMode)
      ? raw.colorMode
      : DEFAULT_SVG_ICON_COLOR_MODE,
  };
}

// data: URL of the pictogram in its colour mode. The sanitized content (a
// root <svg> with a viewBox, no intrinsic size) is nested in a 100 × 100
// wrapper: it gets an intrinsic size (needed by canvas drawImage) and is
// centred by the default preserveAspectRatio (xMidYMid meet).
export function getSvgIconDataUrl(content, colorMode) {
  if (typeof content !== "string" || !content) return null;
  const mode = SVG_ICON_COLOR_MODES.includes(colorMode)
    ? colorMode
    : DEFAULT_SVG_ICON_COLOR_MODE;
  const key = `${mode}|${content}`;
  const cached = dataUrlCache.get(key);
  if (cached) return cached;

  const matrix = TINT_MATRIX[mode];
  const inner = matrix
    ? `<defs><filter id="tint" filterUnits="userSpaceOnUse" x="0" y="0" width="100" height="100" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${matrix}"/></filter></defs><g filter="url(#tint)">${content}</g>`
    : content;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${inner}</svg>`;
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  if (dataUrlCache.size >= CACHE_MAX) dataUrlCache.clear();
  dataUrlCache.set(key, dataUrl);
  return dataUrl;
}

// { content, fileName, colorMode, dataUrl } of an annotation (or of a
// template, passed as the annotation) — null when it has no pictogram.
export default function getAnnotationSvgIcon(annotation) {
  const svgIcon = parseSvgIcon(
    annotation?.svgIcon ??
      (annotation?.annotationTemplateProps ?? annotation?.annotationTemplate)
        ?.svgIcon
  );
  if (!svgIcon) return null;
  return {
    ...svgIcon,
    dataUrl: getSvgIconDataUrl(svgIcon.content, svgIcon.colorMode),
  };
}
