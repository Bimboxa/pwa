// Flags the vector paths of a PDF page (extractPdfPageVectors) for the
// filters that need more than the path itself. Pure (node-tested).
//
// Sets on every path:
//   hatchSpacing: spacing of the hatch the path is a line of, in page
//     points, 0 otherwise (detectPdfHatchPaths);
//   isDiagonal: a stroke whose segments all run at ±45° of the sheet.
// The page is read with a rotation of a multiple of 90°: a diagonal of the
// sheet stays one.

import detectPdfHatchPaths from "./detectPdfHatchPaths.js";

const DIAGONAL_TOLERANCE = (2 * Math.PI) / 180;
// CAD exports snap coordinates on a device grid: the direction of a short
// segment is rough
const SNAP = 0.13;
const MIN_LENGTH = 0.05;

export function isDiagonalPath(path) {
  if (!path.strokeColor || path.fillColor) return false;
  let count = 0;
  for (const ring of path.rings) {
    for (let i = 2; i < ring.length; i += 2) {
      const dx = Math.abs(ring[i] - ring[i - 2]);
      const dy = Math.abs(ring[i + 1] - ring[i - 1]);
      const length = Math.hypot(dx, dy);
      if (length < MIN_LENGTH) continue;
      const gap = Math.abs(Math.atan2(dy, dx) - Math.PI / 4);
      if (gap > DIAGONAL_TOLERANCE + Math.atan2(SNAP, length)) return false;
      count++;
    }
  }
  return count > 0;
}

export default function classifyPdfVectorPaths(paths) {
  const spacings = detectPdfHatchPaths(paths);
  paths.forEach((path, index) => {
    path.hatchSpacing = spacings[index];
    path.isDiagonal = isDiagonalPath(path);
  });
  return paths;
}
