// Abscissa, along a line (point `origin`, UNIT direction `normal`), of the
// point of the line closest to a ray (point `rayOrigin`, UNIT direction
// `rayDirection`). Null when the ray is (almost) parallel to the line: the
// abscissa is then undetermined.
//
// Used by « Déplacer » on an offset zone: the pointer drives the shift of the
// zone along the normal of its base map, and nothing else.
const PARALLEL_EPS = 1e-3;

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

export default function getNormalLineParam({
  origin,
  normal,
  rayOrigin,
  rayDirection,
}) {
  const b = dot(normal, rayDirection);
  const denom = 1 - b * b;
  if (!(denom > PARALLEL_EPS)) return null;
  const w = {
    x: origin.x - rayOrigin.x,
    y: origin.y - rayOrigin.y,
    z: origin.z - rayOrigin.z,
  };
  const d = dot(normal, w);
  const e = dot(rayDirection, w);
  const t = (b * e - d) / denom;
  return Number.isFinite(t) ? t : null;
}
