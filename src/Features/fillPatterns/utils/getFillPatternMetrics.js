import getCotePageScale from "Features/annotations/utils/getCotePageScale";

import {
  DEFAULT_FILL_PATTERN_SCALE,
  FILL_TYPE_PATTERN,
  PATTERN_LINE_WIDTH_MM,
  PATTERN_UNIT_PT,
} from "../constants/fillPatternConstants";
import {
  BUILT_IN_FILL_PATTERN_BY_KEY,
  LEGACY_HATCHING_PATTERN_KEYS,
} from "../data/builtInFillPatterns";

export function getFillPatternScale(annotation) {
  const scale = Number(annotation?.fillPatternScale);
  return scale > 0 ? scale : DEFAULT_FILL_PATTERN_SCALE;
}

// The pattern a resolved annotation is filled with, or null.
export function getAnnotationFillPattern(annotation) {
  if (annotation?.fillType !== FILL_TYPE_PATTERN) return null;
  const pattern = annotation.fillPattern;
  return pattern?.lines?.length ? pattern : null;
}

// Same, plus the pattern standing for the historical screen-size hatchings —
// for the outputs that need a real-world size (DXF).
export function getAnnotationExportFillPattern(annotation) {
  const legacyKey = LEGACY_HATCHING_PATTERN_KEYS[annotation?.fillType];
  if (legacyKey) return BUILT_IN_FILL_PATTERN_BY_KEY[legacyKey];
  return getAnnotationFillPattern(annotation);
}

// Sizes of the pattern of a resolved annotation, in IMAGE PIXELS of its base
// map: `unitPx` = one pattern unit (mm on the sheet × fillPatternScale),
// `lineWidthPx` = the pen width (not scaled by fillPatternScale).
export default function getFillPatternMetrics(annotation) {
  const mmPx = getCotePageScale(annotation) * PATTERN_UNIT_PT;
  return {
    unitPx: mmPx * getFillPatternScale(annotation),
    lineWidthPx: mmPx * PATTERN_LINE_WIDTH_MM,
  };
}
