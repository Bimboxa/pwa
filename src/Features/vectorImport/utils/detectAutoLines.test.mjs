import assert from "node:assert/strict";
import { test } from "node:test";

import detectAutoLines from "./detectAutoLines.js";

// meterByPx = 0.01 → 1 cm = 1 px.
const MBP = 0.01;

const flat = (lines) => lines.flatMap(([a, b]) => [...a, ...b]);

// The four sides of an axis-aligned rectangle, as independent segments.
const box = (x0, y0, x1, y1) => [
  [
    [x0, y0],
    [x1, y0],
  ],
  [
    [x1, y0],
    [x1, y1],
  ],
  [
    [x1, y1],
    [x0, y1],
  ],
  [
    [x0, y1],
    [x0, y0],
  ],
];

const near = (p, x, y, tol = 1e-6) =>
  assert.ok(
    Math.abs(p.x - x) <= tol && Math.abs(p.y - y) <= tol,
    `expected (${x}, ${y}), got (${p.x}, ${p.y})`
  );

const bbox = (points) => ({
  minX: Math.min(...points.map((p) => p.x)),
  maxX: Math.max(...points.map((p) => p.x)),
  minY: Math.min(...points.map((p) => p.y)),
  maxY: Math.max(...points.map((p) => p.y)),
});

// Vectors of the user example (R+1): an L wall meeting a vertical wall (T).
const USER_SEGMENTS = flat([
  // inner contour of the L
  [
    [2371.058, 787.141],
    [2371.058, 753.581],
  ],
  [
    [2371.058, 753.581],
    [2547.121, 753.581],
  ],
  [
    [2547.121, 753.581],
    [2547.121, 785.64],
  ],
  // outer contour of the L, then the left face of the vertical wall
  [
    [2357.514, 787.141],
    [2357.514, 740.038],
  ],
  [
    [2357.514, 740.038],
    [2547.798, 740.038],
  ],
  [
    [2547.798, 740.038],
    [2547.121, 701.433],
  ],
  // right face of the vertical wall
  [
    [2560.664, 786.14],
    [2560.664, 701.599],
  ],
]);
const USER_MBP = 0.014767441860465117;

test("user example, strips: an L of 20 cm and the wall it meets", () => {
  const { lines } = detectAutoLines({
    segments: USER_SEGMENTS,
    meterByPx: USER_MBP,
    lineType: "STRIP",
  });
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.equal(line.type, "STRIP");
    assert.equal(line.strokeWidthCm, 20);
  }
  const corner = lines.find((line) => line.points.length === 3);
  const straight = lines.find((line) => line.points.length === 2);
  assert.ok(corner && straight);

  // The L runs on the outer contour, its band towards the inner one.
  near(corner.points[1], 2357.514, 740.038, 1e-3);
  const [first, , last] =
    corner.points[0].y > corner.points[2].y
      ? corner.points
      : [...corner.points].reverse();
  near(first, 2357.514, 787.141, 1e-3);
  assert.ok(Math.abs(last.y - 740.038) < 1e-3);
  // Its free end enters the vertical wall (T junction), without crossing it.
  assert.ok(last.x > 2547 && last.x < 2560.664);

  // The vertical wall is ONE strip across the mouth of the T.
  const b = bbox(straight.points);
  assert.ok(b.maxY - b.minY > 80);
  assert.ok(b.maxX - b.minX < 1);
});

test("user example, polylines: the axis of each wall", () => {
  const { lines } = detectAutoLines({
    segments: USER_SEGMENTS,
    meterByPx: USER_MBP,
    lineType: "POLYLINE",
  });
  assert.equal(lines.length, 2);
  const corner = lines.find((line) => line.points.length === 3);
  assert.ok(corner);
  assert.equal(corner.strokeWidthCm, 20);
  assert.equal(corner.stripOrientation, undefined);
  near(corner.points[1], 2364.286, 746.81, 0.01);
});

test("walls of different thicknesses are joined, not merged", () => {
  // Horizontal wall of 20 cm, vertical wall of 10 cm meeting at a corner.
  const segments = flat([
    [
      [0, 0],
      [300, 0],
    ],
    [
      [10, 20],
      [300, 20],
    ],
    [
      [0, 0],
      [0, 300],
    ],
    [
      [10, 20],
      [10, 300],
    ],
  ]);
  const { lines } = detectAutoLines({
    segments,
    meterByPx: MBP,
    lineType: "POLYLINE",
  });
  assert.equal(lines.length, 2);
  assert.deepEqual(
    lines.map((l) => l.strokeWidthCm).sort((a, b) => a - b),
    [10, 20]
  );
  // Both walls reach the corner square.
  const thin = lines.find((l) => l.strokeWidthCm === 10);
  const thick = lines.find((l) => l.strokeWidthCm === 20);
  assert.ok(bbox(thin.points).minY < 20);
  assert.ok(bbox(thick.points).minX < 10);
});

test("thickness outside [min, max] gives no wall", () => {
  const segments = flat([
    // 5 cm
    [
      [0, 0],
      [300, 0],
    ],
    [
      [0, 5],
      [300, 5],
    ],
    // 40 cm
    [
      [0, 100],
      [300, 100],
    ],
    [
      [0, 140],
      [300, 140],
    ],
  ]);
  const { lines, reason } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 0);
  assert.equal(reason, "NO_WALL");

  const wide = detectAutoLines({
    segments,
    meterByPx: MBP,
    minThicknessCm: 4,
    maxThicknessCm: 45,
  });
  assert.equal(wide.lines.length, 2);
});

test("visible annotations mask the detection", () => {
  const segments = flat([...box(0, 0, 400, 20), ...box(0, 200, 400, 220)]);
  const maskAnnotations = [
    {
      id: "existing",
      type: "STRIP",
      strokeWidth: 20,
      strokeWidthUnit: "CM",
      stripOrientation: 1,
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
      ],
    },
  ];
  const { lines } = detectAutoLines({
    segments,
    meterByPx: MBP,
    maskAnnotations,
  });
  assert.equal(lines.length, 1);
  assert.ok(lines[0].points.every((p) => p.y >= 200 && p.y <= 220));

  // A wall partly covered keeps its free part only.
  const partial = detectAutoLines({
    segments: flat(box(0, 0, 400, 20)),
    meterByPx: MBP,
    lineType: "POLYLINE",
    maskAnnotations: [
      {
        type: "POLYGON",
        points: [
          { x: -10, y: -10 },
          { x: 200, y: -10 },
          { x: 200, y: 30 },
          { x: -10, y: 30 },
        ],
      },
    ],
  });
  assert.equal(partial.lines.length, 1);
  const b = bbox(partial.lines[0].points);
  assert.ok(b.minX >= 199 && b.minX <= 210, `minX ${b.minX}`);
  near({ x: b.maxX, y: 0 }, 400, 0);
});

test("a second run over the created lines finds nothing", () => {
  const segments = flat(box(0, 0, 400, 20));
  for (const lineType of ["STRIP", "POLYLINE"]) {
    const first = detectAutoLines({ segments, meterByPx: MBP, lineType });
    assert.equal(first.lines.length, 1);
    const maskAnnotations = first.lines.map((line) => ({
      type: line.type,
      strokeWidth: line.strokeWidthCm,
      strokeWidthUnit: "CM",
      stripOrientation: line.stripOrientation,
      points: line.points,
    }));
    const second = detectAutoLines({
      segments,
      meterByPx: MBP,
      lineType,
      maskAnnotations,
    });
    assert.equal(second.lines.length, 0);
    assert.equal(second.reason, "MASKED");
  }
});

test("oblique wall", () => {
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  const at = (t, o) => [100 + c * t - s * o, 100 + s * t + c * o];
  const segments = flat([
    [at(0, 0), at(500, 0)],
    [at(0, 15), at(500, 15)],
  ]);
  const { lines } = detectAutoLines({
    segments,
    meterByPx: MBP,
    lineType: "POLYLINE",
  });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].strokeWidthCm, 15);
  const [x0, y0] = at(0, 7.5);
  const [x1, y1] = at(500, 7.5);
  const [p, q] =
    lines[0].points[0].x < lines[0].points[1].x
      ? lines[0].points
      : [...lines[0].points].reverse();
  near(p, x0, y0, 1e-6);
  near(q, x1, y1, 1e-6);
});

test("layered wall: one line per layer, none across the layers", () => {
  const segments = flat([
    [
      [0, 0],
      [400, 0],
    ],
    [
      [0, 20],
      [400, 20],
    ],
    [
      [0, 30],
      [400, 30],
    ],
  ]);
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.deepEqual(
    lines.map((l) => l.strokeWidthCm).sort((a, b) => a - b),
    [10, 20]
  );
});

test("regular pattern (stair treads) gives no wall", () => {
  const segments = flat(
    Array.from({ length: 8 }, (_, k) => [
      [0, 28 * k],
      [100, 28 * k],
    ])
  );
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 0);
});

test("closed room: one polyline joined at its four corners", () => {
  const segments = flat([...box(0, 0, 500, 400), ...box(20, 20, 480, 380)]);
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].points.length, 5);
  const b = bbox(lines[0].points);
  assert.ok(b.maxX - b.minX > 450 && b.maxY - b.minY > 350);
});

test("staircase wall: one line, whatever the face each piece starts on", () => {
  // Faces of a 20 cm wall turning left then right twice.
  const faceA = [
    [0, -10],
    [310, -10],
    [310, 290],
    [610, 290],
    [610, 590],
    [900, 590],
  ];
  const faceB = [
    [0, 10],
    [290, 10],
    [290, 310],
    [590, 310],
    [590, 610],
    [900, 610],
  ];
  const segments = [];
  for (const face of [faceA, faceB])
    for (let k = 0; k < face.length - 1; k++)
      segments.push(...face[k], ...face[k + 1]);

  const strips = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(strips.lines.length, 1);
  assert.equal(strips.lines[0].points.length, 6);
  // The path follows ONE face from end to end.
  const onFace = (face) =>
    strips.lines[0].points.every((p) =>
      face.some(
        ([x, y]) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6
      )
    );
  assert.ok(onFace(faceA) || onFace(faceB));

  const polylines = detectAutoLines({
    segments,
    meterByPx: MBP,
    lineType: "POLYLINE",
  });
  assert.equal(polylines.lines.length, 1);
  assert.equal(polylines.lines[0].points.length, 6);
});

test("rect: only the vectors crossing it are read", () => {
  const segments = flat([...box(0, 0, 400, 20), ...box(1000, 0, 1400, 20)]);
  const rect = { x: -50, y: -50, width: 600, height: 200 };
  const visible = detectAutoLines({ segments, meterByPx: MBP, rect });
  assert.equal(visible.lines.length, 1);
  assert.ok(visible.lines[0].points.every((p) => p.x <= 400));
  const all = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(all.lines.length, 2);
});

test("no scale", () => {
  const { lines, reason } = detectAutoLines({
    segments: flat(box(0, 0, 400, 20)),
    meterByPx: 0,
  });
  assert.equal(lines.length, 0);
  assert.equal(reason, "NO_SCALE");
});

// --- curved walls ---

// An arc drawn, as in a vector file, by `count` chords.
const chords = (cx, cy, r, a0, a1, count) => {
  const at = (k) => {
    const t = a0 + ((a1 - a0) * k) / count;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  };
  return Array.from({ length: count }, (_, k) => [at(k), at(k + 1)]);
};

const radiusOf = (p, cx, cy) => Math.hypot(p.x - cx, p.y - cy);

test("curved wall: two concentric arcs give one arc band", () => {
  const segments = flat([
    ...chords(1000, 1000, 300, 0, Math.PI / 2, 12),
    ...chords(1000, 1000, 280, 0, Math.PI / 2, 12),
  ]);
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 1);
  const [line] = lines;
  assert.equal(line.type, "STRIP");
  assert.equal(line.strokeWidthCm, 20);
  // square → circle → square, on the outer arc, band towards the centre
  assert.deepEqual(
    line.points.map((p) => p.type ?? "square"),
    ["square", "circle", "square"]
  );
  for (const p of line.points)
    assert.ok(Math.abs(radiusOf(p, 1000, 1000) - 300) < 0.5);
  near(line.points[0], 1300, 1000, 0.5);
  near(line.points[2], 1000, 1300, 0.5);
  assert.equal(line.stripOrientation, 1);
});

test("curved wall: polyline on the mid radius", () => {
  const segments = flat([
    ...chords(1000, 1000, 300, 0, Math.PI / 2, 12),
    ...chords(1000, 1000, 280, 0, Math.PI / 2, 12),
  ]);
  const { lines } = detectAutoLines({
    segments,
    meterByPx: MBP,
    lineType: "POLYLINE",
  });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].points[1].type, "circle");
  for (const p of lines[0].points)
    assert.ok(Math.abs(radiusOf(p, 1000, 1000) - 290) < 0.5);
});

test("curved wall: arcs with different centres are not a wall", () => {
  const segments = flat([
    ...chords(1000, 1000, 300, 0, Math.PI / 2, 12),
    ...chords(1040, 1040, 280, 0, Math.PI / 2, 12),
  ]);
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 0);
});

test("curved wall continued by a straight wall: one line", () => {
  const segments = flat([
    ...chords(1000, 1000, 300, 0, Math.PI / 2, 12),
    ...chords(1000, 1000, 280, 0, Math.PI / 2, 12),
    [
      [1300, 1000],
      [1300, 600],
    ],
    [
      [1280, 1000],
      [1280, 600],
    ],
  ]);
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 1);
  assert.deepEqual(
    lines[0].points.map((p) => p.type ?? "square"),
    ["square", "square", "circle", "square"]
  );
});

test("curved wall: masked by an arc annotation", () => {
  const segments = flat([
    ...chords(1000, 1000, 300, 0, Math.PI / 2, 12),
    ...chords(1000, 1000, 280, 0, Math.PI / 2, 12),
  ]);
  const first = detectAutoLines({ segments, meterByPx: MBP });
  const maskAnnotations = first.lines.map((line) => ({
    type: line.type,
    points: line.points,
    strokeWidth: line.strokeWidthCm,
    strokeWidthUnit: "CM",
    stripOrientation: line.stripOrientation,
  }));
  const second = detectAutoLines({ segments, meterByPx: MBP, maskAnnotations });
  assert.equal(second.lines.length, 0);
  assert.equal(second.reason, "MASKED");
});

test("round wall: two concentric circles", () => {
  const segments = flat([
    ...chords(1000, 1000, 300, 0, 2 * Math.PI, 48),
    ...chords(1000, 1000, 280, 0, 2 * Math.PI, 48),
  ]);
  const { lines } = detectAutoLines({ segments, meterByPx: MBP });
  assert.equal(lines.length, 1);
  assert.ok(lines[0].points.some((p) => p.type === "circle"));
  for (const p of lines[0].points)
    assert.ok(Math.abs(radiusOf(p, 1000, 1000) - 300) < 1);
});

// A long wall: one continuous face, the other face open at each wall that
// butts against it (the vectors of the rooms stop at the partitions).
const butted = (
  wallThickness,
  partitionThickness,
  rooms = 5,
  roomWidth = 400
) => {
  const lines = [
    [
      [0, 0],
      [rooms * (roomWidth + partitionThickness), 0],
    ],
  ];
  let x = 0;
  for (let k = 0; k < rooms; k++) {
    lines.push(
      [
        [x, wallThickness],
        [x + roomWidth, wallThickness],
      ],
      [
        [x, wallThickness],
        [x, wallThickness + 500],
      ],
      [
        [x + roomWidth, wallThickness],
        [x + roomWidth, wallThickness + 500],
      ]
    );
    x += roomWidth + partitionThickness;
  }
  return flat(lines);
};

test("a face open at each butting partition still gives ONE long wall", () => {
  for (const joinMode of ["ALL", "COLLINEAR"]) {
    const { lines } = detectAutoLines({
      segments: butted(20, 20),
      meterByPx: MBP,
      lineType: "STRIP",
      joinMode,
    });
    const long = lines.filter((line) => {
      const b = bbox(line.points);
      return b.maxX - b.minX > 2000;
    });
    assert.equal(long.length, 1, joinMode);
    assert.equal(long[0].strokeWidthCm, 20);
    // the partitions too
    assert.equal(lines.length, 5, joinMode);
  }
});

test("a long wall followed by two small bends is not read as an arc", () => {
  // Each face: 15 m straight, then two short runs turning by 30° and 5° —
  // four points lying on one circle within the arc tolerance.
  const face = (x, y, offset) => {
    const run = (angle, length, from) => [
      from[0] + length * Math.cos((angle * Math.PI) / 180),
      from[1] + length * Math.sin((angle * Math.PI) / 180),
    ];
    const a = [x, y];
    const b = [x + 1500 - offset, y];
    const c = run(30, 150, b);
    const d = run(35, 80, c);
    return [
      [a, b],
      [b, c],
      [c, d],
    ];
  };
  const { lines } = detectAutoLines({
    segments: flat([...face(0, 0, 0), ...face(0, 20, 5.36)]),
    meterByPx: MBP,
    lineType: "POLYLINE",
    joinMode: "COLLINEAR",
  });
  const long = lines.filter((line) => {
    const b = bbox(line.points);
    return b.maxX - b.minX > 1400;
  });
  assert.equal(long.length, 1);
  assert.equal(long[0].strokeWidthCm, 20);
  assert.ok(long[0].points.every((p) => p.type !== "circle"));
});
