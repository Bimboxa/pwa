// Plate dimensions of a surface layout, read from its RECTANGLE template:
// `size {width, height}` in meters (`sizeUnit: "M"`, the only unit a
// RECTANGLE template stores). Lx runs along the parallels of the surface,
// Ly along its profile; `rotated` swaps them (quarter turn of the plate).
//
// Returns { lx, ly, isSquare } or null when the template carries no usable
// dimensions. Pure, node-testable.
export default function getSurfaceLayoutPlateSize(template, rotated = false) {
  const width = Number(template?.size?.width);
  const height = Number(template?.size?.height);
  const unit = template?.sizeUnit ?? "M";
  if (unit !== "M") return null;
  if (!(width > 0) || !(height > 0)) return null;
  const isSquare = Math.abs(width - height) < 1e-6;
  return rotated && !isSquare
    ? { lx: height, ly: width, isSquare }
    : { lx: width, ly: height, isSquare };
}
