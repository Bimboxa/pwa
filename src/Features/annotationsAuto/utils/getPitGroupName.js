// Name of the annotation group of a pit type ("Fosse 1m x 1m x ht. 2m"):
// pits of the same size share one group (Features/annotationGroups), so the
// quantities of a business object can be broken down per pit type.
// Dimensions in meters, rounded to the centimeter; the two plan sides are
// sorted (longest first) so a pit drawn turned by 90° lands in the same
// group. A pit without rectangular sides (complex contour) is named after
// its surface: "Fosse 3,5m² x ht. 2m".
// => null when the dimensions are missing.

function formatMeters(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace(".", ",");
}

export default function getPitGroupName({
  lengthM,
  widthM,
  surfaceM2,
  depthM,
} = {}) {
  if (!(depthM > 0)) return null;
  const heightS = `ht. ${formatMeters(depthM)}m`;
  if (lengthM > 0 && widthM > 0) {
    const [a, b] = [lengthM, widthM].sort((x, y) => y - x);
    return `Fosse ${formatMeters(a)}m x ${formatMeters(b)}m x ${heightS}`;
  }
  if (surfaceM2 > 0) return `Fosse ${formatMeters(surfaceM2)}m² x ${heightS}`;
  return null;
}
