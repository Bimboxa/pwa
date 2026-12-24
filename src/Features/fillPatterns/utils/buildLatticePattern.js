// Builds a pattern from marks placed in a square tile repeated in both
// directions: the PAT line families (DXF / DWG definition) AND the tile itself
// (drawn as a single SVG pattern, much cheaper than one layer per family).
//
// A segment of a repeating tile is one PAT line family only when it runs
// along a direction of the lattice: its direction is given as a pair of small
// integers [a, b] (tile steps). The family then repeats every T·|(a, b)|
// along the line, and from one line to the next by any lattice vector (c, d)
// completing (a, b) into a basis (a·d − b·c = 1).

const round = (v) => Math.round(v * 1e6) / 1e6;

function extendedGcd(a, b) {
  if (b === 0) return [a, 1, 0];
  const [g, x, y] = extendedGcd(b, a % b);
  return [g, y, x - Math.trunc(a / b) * y];
}

function gcd(a, b) {
  return Math.abs(extendedGcd(a, b)[0]);
}

// segment: { x, y, a, b, length } — start point, integer direction, length
// (same unit as the tile).
function getSegmentLine(segment, tileSize) {
  const g = gcd(segment.a, segment.b) || 1;
  const a = segment.a / g;
  const b = segment.b / g;
  const norm = Math.hypot(a, b);
  const period = tileSize * norm;
  // a·x + b·y = ±1 → (c, d) = (−y, x) gives a·d − b·c = ±1
  const [sign, x, y] = extendedGcd(a, b);
  const c = -y * sign;
  const d = x * sign;
  return {
    angle: round((Math.atan2(b, a) * 180) / Math.PI),
    x: round(segment.x),
    y: round(segment.y),
    dx: round((tileSize * (c * a + d * b)) / norm),
    dy: round(tileSize / norm),
    dashes: [round(segment.length), round(-(period - segment.length))],
  };
}

// Triangle from a corner and two integer edge directions:
// A, B = A + m1·s·v1, C = A + m2·s·v2 (the third edge is then a lattice
// direction too).
export function getLatticeTriangle({ x, y, v1, m1 = 1, v2, m2 = 1, s }) {
  const p1 = [v1[0] * m1, v1[1] * m1];
  const p2 = [v2[0] * m2, v2[1] * m2];
  const third = [p2[0] - p1[0], p2[1] - p1[1]];
  return [
    { x, y, a: v1[0], b: v1[1], length: s * Math.hypot(p1[0], p1[1]) },
    { x, y, a: v2[0], b: v2[1], length: s * Math.hypot(p2[0], p2[1]) },
    {
      x: x + s * p1[0],
      y: y + s * p1[1],
      a: third[0],
      b: third[1],
      length: s * Math.hypot(third[0], third[1]),
    },
  ];
}

// → { lines, tile: { size, segments: [[x1, y1, x2, y2]], dots: [[x, y]] } }
// The marks must stay inside the tile (nothing is wrapped across its borders).
export default function buildLatticePattern({
  tileSize,
  segments = [],
  dots = [],
}) {
  const lines = [
    ...segments.map((segment) => getSegmentLine(segment, tileSize)),
    ...dots.map(([x, y]) => ({
      angle: 0,
      x: round(x),
      y: round(y),
      dx: 0,
      dy: tileSize,
      dashes: [0, -tileSize],
    })),
  ];
  const tile = {
    size: tileSize,
    segments: segments.map((segment) => {
      const norm = Math.hypot(segment.a, segment.b);
      return [
        round(segment.x),
        round(segment.y),
        round(segment.x + (segment.a / norm) * segment.length),
        round(segment.y + (segment.b / norm) * segment.length),
      ];
    }),
    dots: dots.map(([x, y]) => [round(x), round(y)]),
  };
  return { lines, tile };
}
