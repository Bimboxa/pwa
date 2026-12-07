// Variants of a guideLine ("Ligne guide"), mutually exclusive:
//   - SLOPE  (default): ramp axis, heights rise along the line (slopePct).
//   - STAIRS (isStairs): flight of steps, see getGuideLineStairsLayout.
//   - SPAN   (isSpan):   span direction of a slab ("sens de portée"). Purely
//                        graphic: a half-barbed span symbol at the middle of the
//                        line, no effect on heights (slopePct is reset to 0).

export const GUIDE_LINE_VARIANTS = [
  { key: "SLOPE", label: "Pente", shortLabel: "Pente" },
  { key: "STAIRS", label: "Escaliers", shortLabel: "Esc." },
  { key: "SPAN", label: "Portée", shortLabel: "Portée" },
];

export function getGuideLineVariant(guideLine) {
  if (guideLine?.isSpan) return "SPAN";
  if (guideLine?.isStairs) return "STAIRS";
  return "SLOPE";
}

// Patch to write on the guideLine when switching variant. `stairsCount` seeds
// an explicit step count when enabling stairs so the DB record is complete.
export function getGuideLineVariantPatch(variant, { stairsCount = 1 } = {}) {
  if (variant === "STAIRS") {
    return { isStairs: true, isSpan: false, stairsCount };
  }
  if (variant === "SPAN") {
    return { isStairs: false, isSpan: true, slopePct: 0 };
  }
  return { isStairs: false, isSpan: false };
}
