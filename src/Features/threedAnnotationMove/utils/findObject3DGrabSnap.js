import { Vector3 } from "three";

// Grab-phase snap of the 3D « Déplacer » tool on an imported 3D object
// (OBJECT_3D). Without « Accroche sur les sommets (3D) » its meshes are out
// of the snap index (userData.noVertexSnap, see buildIndex): the cursor on
// the object is resolved by a ray cast instead — nothing is indexed, so a
// heavy GLB costs nothing while the tool is not hovering it.
// The grabbed point is the vertex of the hit triangle closest to the cursor
// when it lies within `pixelThreshold` px, else the hit point itself.
// `raycaster` is set from the cursor here.
// Returns { position: Vector3 (world), kind: "VERTEX", meshKey, nodeId } —
// `meshKey` lets resolveAnnotationFromSnap find the annotation — or null.

const isObject3DRoot = (obj) =>
  obj.userData?.nodeType === "ANNOTATION" &&
  obj.userData?.annotationType === "OBJECT_3D";

function collectObject3DRoots(node, roots) {
  if (!node || node.visible === false) return; // hidden subtree
  if (isObject3DRoot(node)) {
    roots.push(node);
    return;
  }
  for (const child of node.children) collectObject3DRoots(child, roots);
}

// False when the hit mesh, or an ancestor below the scene, is hidden (the
// raycaster does not test visibility).
function isShown(obj) {
  for (let node = obj; node; node = node.parent) {
    if (node.visible === false) return false;
  }
  return true;
}

function getNodeId(obj) {
  for (let node = obj; node; node = node.parent) {
    if (isObject3DRoot(node)) return node.userData.nodeId ?? null;
  }
  return null;
}

// World position of the vertex of the hit triangle closest to the cursor on
// screen, within the threshold. Null otherwise (instanced / skinned meshes:
// their vertices are not at the attribute positions).
function findNearTriangleVertex(
  hit,
  mouseNdc,
  camera,
  canvasSize,
  pixelThreshold
) {
  const mesh = hit.object;
  const position = mesh.geometry?.attributes?.position;
  if (!hit.face || !position || !canvasSize) return null;
  if (mesh.isInstancedMesh || mesh.isSkinnedMesh) return null;

  const halfW = canvasSize.width / 2;
  const halfH = canvasSize.height / 2;
  const mouseX = mouseNdc.x * halfW;
  const mouseY = mouseNdc.y * halfH;

  let best = null;
  let bestSq = pixelThreshold * pixelThreshold;
  const projected = new Vector3();
  for (const index of [hit.face.a, hit.face.b, hit.face.c]) {
    const world = new Vector3()
      .fromBufferAttribute(position, index)
      .applyMatrix4(mesh.matrixWorld);
    projected.copy(world).project(camera);
    const dx = projected.x * halfW - mouseX;
    const dy = projected.y * halfH - mouseY;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestSq) {
      bestSq = d2;
      best = world;
    }
  }
  return best;
}

export default function findObject3DGrabSnap(
  editor,
  mouseNdc,
  camera,
  raycaster,
  canvasSize,
  pixelThreshold = 12
) {
  const scene = editor?.sceneManager?.scene;
  if (!scene || !camera) return null;

  const roots = [];
  collectObject3DRoots(scene, roots);
  if (!roots.length) return null;

  raycaster.setFromCamera(mouseNdc, camera);
  const hit = raycaster
    .intersectObjects(roots, true)
    .find((h) => h.object.isMesh && isShown(h.object));
  if (!hit) return null;

  const vertex = findNearTriangleVertex(
    hit,
    mouseNdc,
    camera,
    canvasSize,
    pixelThreshold
  );
  return {
    position: vertex ?? hit.point.clone(),
    kind: "VERTEX",
    meshKey: hit.object.uuid,
    nodeId: getNodeId(hit.object),
  };
}
