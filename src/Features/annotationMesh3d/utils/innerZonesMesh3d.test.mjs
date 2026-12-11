import assert from "node:assert/strict";
import { test } from "node:test";

import buildMesh3dFromTriangles from "./buildMesh3dFromTriangles.js";
import isAnnotationConvertibleToMesh3d from "./isAnnotationConvertibleToMesh3d.js";
import isMesh3dClosed from "./isMesh3dClosed.js";

// Box 4 x 4 x 1 whose top (and bottom) is triangulated on an inner 2 x 2
// loop: labels 1 = ring, 2 = core on the caps, 0 on the sides.
const O = [0, 4];
const I = [1, 3];
const cap = (z, up) => {
  const tris = [];
  const labels = [];
  const quad = (a, b, c, d, label) => {
    const p = [a, b, c, d].map(([x, y]) => [x, y, z]);
    const list = up
      ? [p[0], p[1], p[2], p[0], p[2], p[3]]
      : [p[0], p[2], p[1], p[0], p[3], p[2]];
    tris.push(...list.flat());
    labels.push(label, label);
  };
  // core
  quad([I[0], I[0]], [I[1], I[0]], [I[1], I[1]], [I[0], I[1]], 2);
  // ring: four trapezoids
  quad([O[0], O[0]], [O[1], O[0]], [I[1], I[0]], [I[0], I[0]], 1);
  quad([O[1], O[0]], [O[1], O[1]], [I[1], I[1]], [I[1], I[0]], 1);
  quad([O[1], O[1]], [O[0], O[1]], [I[0], I[1]], [I[1], I[1]], 1);
  quad([O[0], O[1]], [O[0], O[0]], [I[0], I[0]], [I[0], I[1]], 1);
  return { tris, labels };
};
const sides = () => {
  const corners = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ];
  const tris = [];
  const labels = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    const p = [
      [...a, 0],
      [...b, 0],
      [...b, 1],
      [...a, 1],
    ];
    tris.push(...[p[0], p[1], p[2], p[0], p[2], p[3]].flat());
    labels.push(0, 0);
  });
  return { tris, labels };
};

test("coplanar inner zones stay two faces of a closed mesh", () => {
  const parts = [cap(1, true), cap(0, false), sides()];
  const positions = parts.flatMap((part) => part.tris);
  const labels = parts.flatMap((part) => part.labels);
  const merged = buildMesh3dFromTriangles({ positions });
  assert.equal(merged.faces.length, 6);
  const mesh = buildMesh3dFromTriangles({ positions, labels });
  // 4 sides + (ring + core) x 2 caps
  assert.equal(mesh.faces.length, 8);
  assert.equal(mesh.faces.filter((face) => face.holes?.length).length, 2);
  assert.equal(isMesh3dClosed(mesh), true);
});

test("flat inner lines do not prevent the conversion", () => {
  const line = { points: [{ pointId: "a" }, { pointId: "b" }] };
  const base = { type: "POLYGON", innerLines: [line] };
  assert.equal(isAnnotationConvertibleToMesh3d(base), true);
  assert.equal(
    isAnnotationConvertibleToMesh3d({
      ...base,
      innerPoints: [{ id: "a", offsetTop: 0.2 }],
    }),
    false
  );
  assert.equal(
    isAnnotationConvertibleToMesh3d({
      ...base,
      innerLineFaces: [{ id: "f", delta: -0.1 }],
    }),
    false
  );
  // ... except for the face selection (display only).
  assert.equal(
    isAnnotationConvertibleToMesh3d(
      { ...base, innerLineFaces: [{ id: "f", delta: -0.1 }] },
      { allowRaisedInnerLines: true }
    ),
    true
  );
});
