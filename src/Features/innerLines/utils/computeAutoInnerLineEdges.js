import triangulateAnnotationGeometry from "Features/geometry/utils/triangulateAnnotationGeometry";

// Folds finer than this (degrees) are not folds: the two faces are coplanar.
const FOLD_MIN_DEG = 0.5;

// AUTO inner lines of a POLYGON: the edges its 3D top face folds on that the
// user did not draw.
//
// Once vertices carry their own heights, the faces delimited by the drawn
// (manual) inner lines are not always planar: the triangulation then folds
// them along diagonals that only exist in 3D. Those diagonals are returned
// here so they can be stored as inner lines too (`isAuto`) and show in 2D.
//
// Always computed from the MANUAL lines alone: an auto line whose two sides
// became coplanar is simply not returned any more. The result is stable —
// once the returned edges are constraints, every remaining face is planar,
// so re-triangulating it folds nowhere.
//
// Inputs, all in ONE metric unit (x, y in meters like the offsets):
//   - contour: [{id?, x, y, offsetTop?, offsetBottom?}] (arc samples: no id)
//   - holes: cut rings (same shape)
//   - innerPoints: [{id, x, y, offsetTop?, offsetBottom?}]
//   - manualEdges: [[idA, idB]] — the user-drawn inner lines
//   - vertexIds: Set of the ids a line may join (contour vertices + inner
//     points — never a cut vertex or an arc sample)
//
// Returns [[idA, idB], ...].
export default function computeAutoInnerLineEdges({
  contour,
  holes = [],
  innerPoints = [],
  manualEdges = [],
  vertexIds,
}) {
  if (!Array.isArray(contour) || contour.length < 3) return [];
  const { topMesh } = triangulateAnnotationGeometry({
    contour,
    holes,
    innerPoints,
    innerGraph: manualEdges.length ? { edges: manualEdges } : null,
  });
  const points = topMesh?.points || [];
  const tris = topMesh?.tris || [];
  if (tris.length < 2) return [];

  const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const known = new Set(manualEdges.map(([a, b]) => pairKey(a, b)));
  // Contour edges are never inner lines.
  contour.forEach((p, i) => {
    const q = contour[(i + 1) % contour.length];
    if (p?.id && q?.id) known.add(pairKey(p.id, q.id));
  });

  const zOf = (p) => (p.offsetBottom ?? 0) + (p.offsetTop ?? 0);
  const normalOf = ([a, b, c]) => {
    const pa = points[a];
    const pb = points[b];
    const pc = points[c];
    const ux = pb.x - pa.x;
    const uy = pb.y - pa.y;
    const uz = zOf(pb) - zOf(pa);
    const vx = pc.x - pa.x;
    const vy = pc.y - pa.y;
    const vz = zOf(pc) - zOf(pa);
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(n[0], n[1], n[2]);
    return len > 0 ? n.map((v) => v / len) : null;
  };

  // Mesh edge (vertex index pair) -> the triangles sharing it.
  const trisByEdge = new Map();
  tris.forEach((tri, t) => {
    for (const [i, j] of [
      [tri[0], tri[1]],
      [tri[1], tri[2]],
      [tri[2], tri[0]],
    ]) {
      const key = i < j ? `${i}_${j}` : `${j}_${i}`;
      if (!trisByEdge.has(key)) trisByEdge.set(key, { i, j, tris: [] });
      trisByEdge.get(key).tris.push(t);
    }
  });

  const sinMin = Math.sin((FOLD_MIN_DEG * Math.PI) / 180);
  const normals = tris.map(normalOf);
  const edges = [];
  for (const { i, j, tris: sharing } of trisByEdge.values()) {
    if (sharing.length !== 2) continue;
    const idA = points[i]?.id;
    const idB = points[j]?.id;
    if (!idA || !idB || idA === idB) continue;
    if (vertexIds && (!vertexIds.has(idA) || !vertexIds.has(idB))) continue;
    const key = pairKey(idA, idB);
    if (known.has(key)) continue;
    const n1 = normals[sharing[0]];
    const n2 = normals[sharing[1]];
    if (!n1 || !n2) continue;
    const cross = Math.hypot(
      n1[1] * n2[2] - n1[2] * n2[1],
      n1[2] * n2[0] - n1[0] * n2[2],
      n1[0] * n2[1] - n1[1] * n2[0]
    );
    if (cross <= sinMin) continue;
    known.add(key);
    edges.push([idA, idB]);
  }
  return edges;
}
