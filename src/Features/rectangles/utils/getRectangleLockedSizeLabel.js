import getRectangleSizeLocks from "Features/rectangles/utils/getRectangleSizeLocks";

// Suffix shown after the name of a RECTANGLE template whose dimensions are
// locked (padlocks of the template form), in the template lists and legends:
//   - both locked → "[2.00m x 1.00m]" (Lx x Ly)
//   - one locked  → "[Lx 2.00m]" or "[Ly 1.00m]"
// Returns null when nothing is locked, for another shape, or when the size is
// not in metres.

function formatMeters(value) {
  return `${Number(value).toFixed(2)}m`;
}

export default function getRectangleLockedSizeLabel(template) {
  if (!template) return null;
  const shape = template.drawingShape ?? template.type;
  if (shape !== "RECTANGLE") return null;
  if ((template.sizeUnit ?? "M") !== "M") return null;

  const { lockedWidth, lockedHeight } = getRectangleSizeLocks(template);
  const { width, height } = template.size ?? {};

  if (lockedWidth && lockedHeight) {
    return `[${formatMeters(width)} x ${formatMeters(height)}]`;
  }
  if (lockedWidth) return `[Lx ${formatMeters(width)}]`;
  if (lockedHeight) return `[Ly ${formatMeters(height)}]`;
  return null;
}
