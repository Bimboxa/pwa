// 2D affine helpers shared by the vector importers. A matrix is the usual
// [a, b, c, d, e, f] column layout: x' = a·x + c·y + e, y' = b·x + d·y + f.
const TAU = Math.PI * 2;

export const IDENTITY_MATRIX = [1, 0, 0, 1, 0, 0];

export function transform(p, m) {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  };
}

export function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

export function sampleArc(center, radius, start, sweep) {
  const count = Math.max(2, Math.ceil(Math.abs(sweep) / (TAU / 256)));
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = start + (sweep * i) / count;
    return {
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    };
  });
}
