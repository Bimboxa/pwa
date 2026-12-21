import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import collectAnnotationSectionMeshes from "Features/threedEditor/js/utilsClipping/collectAnnotationSectionMeshes";

// Meshes a base map plane can cut, as displayed in the 3D scene: the solids
// of the visible annotations (extrusions, revolutions, 3D objects, meshes —
// collectAnnotationSectionMeshes) and the faces of the visible GLB scenes
// (`userData.isScene3dGlb`: the only decor that keeps its CPU geometry).
// → THREE.Mesh[]
export default function collectSectionMeshesService() {
  const sceneManager = getActiveThreedEditor()?.sceneManager;
  if (!sceneManager) return [];
  sceneManager.scene?.updateMatrixWorld(true);

  const meshes = collectAnnotationSectionMeshes(
    sceneManager.annotationsManager,
    { visibleOnly: true }
  );

  const groups = sceneManager.imagesManager?.imagesMap || {};
  Object.values(groups).forEach((group) => {
    if (!group?.visible) return;
    group.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      if (!child.userData?.isScene3dGlb) return;
      if (isChainVisible(child, group)) meshes.push(child);
    });
  });
  return meshes;
}

function isChainVisible(mesh, root) {
  let node = mesh;
  while (node) {
    if (!node.visible) return false;
    if (node === root) return true;
    node = node.parent;
  }
  return true;
}
