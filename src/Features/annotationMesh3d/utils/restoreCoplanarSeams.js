import { getFaceNormal } from "./mesh3dTopology.js";
import splitMesh3dAlongPath from "./splitMesh3dAlongPath.js";

// Two faces are coplanar neighbours when their unit normals agree to this.
const MIN_COPLANAR_DOT = 1 - 1e-6;

// Re-draws on a CARVED mesh the edges its source mesh had between two
// COPLANAR faces (a break point on a straight wall, a line drawn on a face):
// the carved-soup conversion merges the coplanar triangles of a plane into
// one face (buildMesh3dFromCarvedTriangles), which loses them.
//
// The seams are chained into paths (from a junction / an end to the next) and
// each path is applied as a « Crayon » line (splitMesh3dAlongPath: all or
// nothing per path). Best effort: a path the carve interrupted (it crosses a
// hole, its face is gone) is left out; the passes go on while one path lands,
// since a path may end on another one.
//
// source / carved: LOCAL meshes in the same frame. Returns the carved mesh
// with the seams back (the same object when there is none to restore).
//
// Pure: node-testable.
export default function restoreCoplanarSeams(source, carved) {
  if (!source?.faces?.length || !carved?.faces?.length) return carved;
  let paths = getCoplanarSeamPaths(source);
  let mesh = carved;
  let progressed = true;
  while (paths.length && progressed) {
    progressed = false;
    const left = [];
    for (const path of paths) {
      const split = splitMesh3dAlongPath(mesh, path.points, {
        closed: path.closed,
      });
      if (split?.mesh) {
        mesh = split.mesh;
        progressed = true;
      } else {
        left.push(path);
      }
    }
    paths = left;
  }
  return mesh;
}

// Paths ([{ points: [{x, y, z}], closed }]) of the edges of a mesh shared by
// two coplanar faces.
export function getCoplanarSeamPaths(mesh) {
  const normals = mesh.faces.map((face) => getFaceNormal(mesh.vertices, face));
  const facesByEdge = new Map();
  mesh.faces.forEach((face, faceIndex) => {
    for (const loop of [face.loop, ...(face.holes || [])]) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        if (a === b) continue;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (!facesByEdge.has(key)) facesByEdge.set(key, []);
        facesByEdge.get(key).push(faceIndex);
      }
    }
  });

  // Seam graph: vertex -> neighbours.
  const neighbours = new Map();
  const link = (a, b) => {
    if (!neighbours.has(a)) neighbours.set(a, new Set());
    neighbours.get(a).add(b);
  };
  for (const [key, faces] of facesByEdge) {
    if (faces.length !== 2 || faces[0] === faces[1]) continue;
    const n0 = normals[faces[0]];
    const n1 = normals[faces[1]];
    if (n0.x * n1.x + n0.y * n1.y + n0.z * n1.z < MIN_COPLANAR_DOT) continue;
    const [a, b] = key.split("|").map(Number);
    link(a, b);
    link(b, a);
  }
  if (!neighbours.size) return [];

  const visited = new Set();
  const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const toPoint = (index) => {
    const v = mesh.vertices[index];
    return { x: v.x, y: v.y, z: v.z };
  };
  const walk = (start, next) => {
    const chain = [start, next];
    visited.add(edgeKey(start, next));
    let previous = start;
    let current = next;
    while (neighbours.get(current).size === 2 && current !== start) {
      const following = [...neighbours.get(current)].find(
        (v) => v !== previous
      );
      if (visited.has(edgeKey(current, following))) break;
      visited.add(edgeKey(current, following));
      chain.push(following);
      previous = current;
      current = following;
    }
    return chain;
  };

  const paths = [];
  const pushChain = (chain) => {
    const closed = chain.length > 3 && chain[0] === chain[chain.length - 1];
    paths.push({
      points: (closed ? chain.slice(0, -1) : chain).map(toPoint),
      closed,
    });
  };
  // Open chains first, from the ends and the junctions…
  for (const [vertex, set] of neighbours) {
    if (set.size === 2) continue;
    for (const next of set) {
      if (!visited.has(edgeKey(vertex, next))) pushChain(walk(vertex, next));
    }
  }
  // …then the loops (every vertex of degree 2).
  for (const [vertex, set] of neighbours) {
    for (const next of set) {
      if (!visited.has(edgeKey(vertex, next))) pushChain(walk(vertex, next));
    }
  }
  return paths;
}
