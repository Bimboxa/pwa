// Filters of the vectors of a PDF page (extractPdfPageVectors) offered by
// the base map creator. Pure (node-tested).
//
// filters: {
//   includeStrokes, includeFills,       // what kind of drawing is kept
//   darkOnly,                           // black / dark grey only
//   disabledColors: ["#rrggbb"],        // unchecked colours
//   disabledLayers: [name],             // unchecked layers of the PDF
//   minLineWidth, maxLineWidth,         // page points, strokes only
//   minSize,                            // page points, largest side
//   excludeHatches,                     // drop the hatch lines…
//   maxHatchSpacing,                    // …of the hatches up to this spacing
//   excludeDiagonals,                   // drop the strokes drawn at ±45°
// }
// Widths, sizes and spacings are in page points (1 pt = 1/72 in).
//
// Hatches and diagonals are read on the flags `hatchSpacing` / `isDiagonal`
// of the paths (classifyPdfVectorPaths); stored filters without these keys
// keep everything, as before.

export const POINTS_PER_MM = 72 / 25.4;
// « no maximum » line width. Finite: the filters are stored with the base
// map (JSON), where Infinity would not survive.
export const NO_MAX_LINE_WIDTH = 100000;
// Hatches of a plan are a fraction of a millimetre to 2 mm apart; stair
// treads and paving joints, read as hatches too, are further apart.
export const DEFAULT_MAX_HATCH_SPACING = 2 * POINTS_PER_MM;

// « Traits foncés »: the black / dark grey linework, without the fills, the
// hatches and the tiny strokes (dashes, hatch dots). No width bound: CAD exports often
// declare every line with a null width (thinnest line of the device).
// « Tout »: everything the page draws.
export const PDF_VECTOR_PRESETS = {
  DARK_LINES: {
    includeStrokes: true,
    includeFills: false,
    darkOnly: true,
    minLineWidth: 0,
    maxLineWidth: NO_MAX_LINE_WIDTH,
    minSize: 3,
    excludeHatches: true,
    excludeDiagonals: false,
  },
  ALL: {
    includeStrokes: true,
    includeFills: true,
    darkOnly: false,
    minLineWidth: 0,
    maxLineWidth: NO_MAX_LINE_WIDTH,
    minSize: 0,
    excludeHatches: false,
    excludeDiagonals: false,
  },
};

export const DEFAULT_PDF_VECTOR_FILTERS = {
  ...PDF_VECTOR_PRESETS.DARK_LINES,
  maxHatchSpacing: DEFAULT_MAX_HATCH_SPACING,
  disabledColors: [],
  // null: the layers hidden in the PDF itself, until the user chooses
  disabledLayers: null,
};

const DARK_MAX_LUMA = 0.45;
const DARK_MAX_SATURATION = 0.1;

const darkCache = new Map();
export function isDarkColor(hex) {
  let dark = darkCache.get(hex);
  if (dark === undefined) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const saturation = Math.max(r, g, b) - Math.min(r, g, b);
    dark = luma <= DARK_MAX_LUMA && saturation <= DARK_MAX_SATURATION;
    darkCache.set(hex, dark);
  }
  return dark;
}

// Is the path a line of a hatch the filters drop?
export function isExcludedHatch(path, filters) {
  return (
    Boolean(filters.excludeHatches) &&
    path.hatchSpacing > 0 &&
    path.hatchSpacing <= (filters.maxHatchSpacing ?? DEFAULT_MAX_HATCH_SPACING)
  );
}

// Is the path a ±45° stroke the filters drop?
export function isExcludedDiagonal(path, filters) {
  return Boolean(filters.excludeDiagonals) && Boolean(path.isDiagonal);
}

// What is kept of each path: [{ path, stroke: boolean, fill: boolean }].
export default function filterPdfVectorPaths(paths, filters, options = {}) {
  const disabledColors = new Set(filters.disabledColors ?? []);
  const disabledLayers = new Set(
    filters.disabledLayers ?? options.defaultDisabledLayers ?? []
  );
  const colorOk = (color) =>
    !disabledColors.has(color) && (!filters.darkOnly || isDarkColor(color));
  const kept = [];
  for (const path of paths ?? []) {
    if (disabledLayers.has(path.layer)) continue;
    if (path.size < filters.minSize) continue;
    if (isExcludedHatch(path, filters)) continue;
    if (isExcludedDiagonal(path, filters)) continue;
    const fill =
      Boolean(filters.includeFills) &&
      Boolean(path.fillColor) &&
      colorOk(path.fillColor);
    const stroke =
      Boolean(filters.includeStrokes) &&
      Boolean(path.strokeColor) &&
      path.lineWidth >= filters.minLineWidth &&
      path.lineWidth <= filters.maxLineWidth &&
      colorOk(path.strokeColor);
    if (fill || stroke) kept.push({ path, stroke, fill });
  }
  return kept;
}

// The filters as they are stored with a base map: the layers hidden in the
// PDF itself are written down.
export function resolvePdfVectorFilters(filters, defaultDisabledLayers) {
  return {
    ...filters,
    disabledColors: [...(filters.disabledColors ?? [])],
    disabledLayers: [
      ...(filters.disabledLayers ?? defaultDisabledLayers ?? []),
    ],
  };
}

// Colours and layers of a page with their number of paths, most used first:
// { colors: [{ color, count }], layers: [{ name, count }] }.
export function getPdfVectorGroups(paths) {
  const colors = new Map();
  const layers = new Map();
  const add = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const path of paths ?? []) {
    add(layers, path.layer);
    if (path.strokeColor) add(colors, path.strokeColor);
    if (path.fillColor && path.fillColor !== path.strokeColor)
      add(colors, path.fillColor);
  }
  const sorted = (map, key) =>
    [...map.entries()]
      .map(([value, count]) => ({ [key]: value, count }))
      .sort((a, b) => b.count - a.count);
  return { colors: sorted(colors, "color"), layers: sorted(layers, "name") };
}

// Why the filters keep nothing of a page: the number of paths stopped by
// each filter, a path counting once, at the first filter that stops it
// (same order as filterPdfVectorPaths; a path both stroked and filled is
// read as a stroke).
//   { layer, size, hatch, diagonal, strokesOff, fillsOff, lineWidth, color }
export function getPdfVectorExclusions(paths, filters, options = {}) {
  const disabledColors = new Set(filters.disabledColors ?? []);
  const disabledLayers = new Set(
    filters.disabledLayers ?? options.defaultDisabledLayers ?? []
  );
  const colorOk = (color) =>
    !disabledColors.has(color) && (!filters.darkOnly || isDarkColor(color));
  const counts = {
    layer: 0,
    size: 0,
    hatch: 0,
    diagonal: 0,
    strokesOff: 0,
    fillsOff: 0,
    lineWidth: 0,
    color: 0,
  };
  for (const path of paths ?? []) {
    if (disabledLayers.has(path.layer)) counts.layer++;
    else if (path.size < filters.minSize) counts.size++;
    else if (isExcludedHatch(path, filters)) counts.hatch++;
    else if (isExcludedDiagonal(path, filters)) counts.diagonal++;
    else if (path.strokeColor) {
      if (!filters.includeStrokes) counts.strokesOff++;
      else if (
        !(
          path.lineWidth >= filters.minLineWidth &&
          path.lineWidth <= filters.maxLineWidth
        )
      )
        counts.lineWidth++;
      else if (!colorOk(path.strokeColor)) counts.color++;
    } else if (path.fillColor) {
      if (!filters.includeFills) counts.fillsOff++;
      else if (!colorOk(path.fillColor)) counts.color++;
    }
  }
  return counts;
}
