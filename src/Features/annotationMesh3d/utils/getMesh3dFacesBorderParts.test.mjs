// node src/Features/annotationMesh3d/utils/getMesh3dFacesBorderParts.test.mjs
import assert from "node:assert/strict";

import { getMesh3dFacesEdges } from "./getMesh3dComponentParts.js";
import getMesh3dFacesBorderParts from "./getMesh3dFacesBorderParts.js";

// Unit cube (bottom 0-3, top 4-7).
const cubeFaces = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
].map((loop) => ({ loop, holes: [] }));

// one face of a cube: that face and its four edges only

{
  const facesEdges = getMesh3dFacesEdges({ faces: cubeFaces });
  const { faceIndices, edges } = getMesh3dFacesBorderParts(facesEdges, 3);
  assert.deepEqual(faceIndices, [3]);
  assert.deepEqual(edges.map(([a, b]) => `${a}_${b}`).sort(), [
    "1_2",
    "1_5",
    "2_6",
    "5_6",
  ]);
}

// a selection that does not hold the seed is ignored

{
  const facesEdges = getMesh3dFacesEdges({ faces: cubeFaces });
  const { faceIndices } = getMesh3dFacesBorderParts(facesEdges, 3, [0, 1]);
  assert.deepEqual(faceIndices, [3]);
}

// a group holding the seed (smooth surface): its rim, not the joints

{
  const facesEdges = getMesh3dFacesEdges({ faces: cubeFaces });
  const { faceIndices, edges } = getMesh3dFacesBorderParts(
    facesEdges,
    3,
    [2, 3]
  );
  assert.deepEqual(faceIndices, [3, 2]);
  assert.equal(edges.length, 6);
  assert.ok(!edges.some(([a, b]) => a === 1 && b === 5), "joint left out");
}

// a hole: its edges bound the face

{
  const facesEdges = getMesh3dFacesEdges({
    faces: [{ loop: [0, 1, 2, 3], holes: [[4, 6, 5]] }],
  });
  assert.equal(getMesh3dFacesBorderParts(facesEdges, 0).edges.length, 7);
}

// unknown (hidden) seed is empty

{
  const facesEdges = getMesh3dFacesEdges({ faces: cubeFaces }).filter(
    (entry) => entry.faceIndex !== 1
  );
  assert.deepEqual(getMesh3dFacesBorderParts(facesEdges, 1), {
    faceIndices: [],
    edges: [],
  });
}

console.log("getMesh3dFacesBorderParts: ok");
