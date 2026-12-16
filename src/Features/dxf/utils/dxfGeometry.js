import { sampleArc } from "../../vectorImport/utils/vectorGeometry.js";

export function polylinePoints(vertices, closed) {
  const points = [];
  const count = closed ? vertices.length : vertices.length - 1;
  for (let i = 0; i < count; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const bulge = a.bulge ?? 0;
    if (!bulge || Math.hypot(b.x - a.x, b.y - a.y) < 1e-12) {
      points.push(a);
      continue;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const factor = (1 - bulge * bulge) / (4 * bulge);
    const center = {
      x: (a.x + b.x) / 2 - dy * factor,
      y: (a.y + b.y) / 2 + dx * factor,
    };
    points.push(
      ...sampleArc(
        center,
        Math.hypot(a.x - center.x, a.y - center.y),
        Math.atan2(a.y - center.y, a.x - center.x),
        4 * Math.atan(bulge)
      ).slice(0, -1)
    );
  }
  if (!closed && vertices.length) points.push(vertices[vertices.length - 1]);
  return points;
}
