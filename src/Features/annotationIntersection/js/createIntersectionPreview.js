import { Vector2 } from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

import { MESH3D_PART_SELECTED_COLOR } from "Features/annotationMesh3d/constants/mesh3dPartColors";

// Preview of « Intersection » in the 3D scene: the annotations taking part
// turn see-through for the time of the tool, and the crossing curve blinks
// over them in the fluo green of a selected part.

// The annotations keep this share of their opacity.
const GHOST_OPACITY_RATIO = 0.25;
const CURVE_WIDTH_PX = 4;
const BLINK_PERIOD_MS = 450;
// Above the transparent annotations (and their own overlays).
const CURVE_RENDER_ORDER = 10000;

// A see-through CLONE of each material of the object: materials are shared
// between annotations (same template), the others must stay as they are.
// Returns the function putting the originals back.
function ghostObject(root) {
  const restores = [];
  root.traverse((child) => {
    const { material } = child;
    if (!material || child.userData?.isIntersectionPreview) return;
    const toGhost = (source) => {
      if (!source?.clone || typeof source.opacity !== "number") return source;
      const ghost = source.clone();
      ghost.transparent = true;
      ghost.opacity = source.opacity * GHOST_OPACITY_RATIO;
      ghost.depthWrite = false;
      ghost.needsUpdate = true;
      return ghost;
    };
    const ghosted = Array.isArray(material)
      ? material.map(toGhost)
      : toGhost(material);
    child.material = ghosted;
    restores.push(() => {
      // Rebuilt or re-styled meanwhile: leave what is there.
      if (child.material === ghosted) child.material = material;
      [ghosted].flat().forEach((ghost, index) => {
        if (ghost !== [material].flat()[index]) ghost?.dispose?.();
      });
    });
  });
  return () => restores.forEach((restore) => restore());
}

// sceneManager: the SceneManager of the active editor. annotationIds: the
// annotations to turn see-through.
// → { setCurves(curves), dispose() } — curves: [{ points: [Vector3] (WORLD),
//   closed }].
export default function createIntersectionPreview({
  sceneManager,
  annotationIds,
}) {
  const { scene, renderer } = sceneManager;
  const manager = sceneManager.annotationsManager;
  const render = () => sceneManager.renderScene?.();

  // See-through annotations, re-applied when the scene rebuilds an object.
  const ghosts = new Map(); // id → { root, restore }
  function syncGhosts() {
    let changed = false;
    for (const id of annotationIds) {
      const root = manager?.annotationsObjectsMap?.[id] ?? null;
      const current = ghosts.get(id);
      if (current?.root === root) continue;
      current?.restore();
      if (root) ghosts.set(id, { root, restore: ghostObject(root) });
      else ghosts.delete(id);
      changed = true;
    }
    return changed;
  }

  const material = new LineMaterial({
    color: MESH3D_PART_SELECTED_COLOR,
    linewidth: CURVE_WIDTH_PX,
    resolution: new Vector2(1, 1),
    worldUnits: false,
    // Opaque to the eye, but drawn in the transparent pass — after the
    // see-through annotations, whatever the depth.
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  let lines = null;
  function syncResolution() {
    const canvas = renderer?.domElement;
    material.resolution.set(
      canvas?.clientWidth || 1,
      canvas?.clientHeight || 1
    );
  }

  function clearCurves() {
    if (!lines) return;
    lines.removeFromParent();
    lines.geometry.dispose();
    lines = null;
  }

  function setCurves(curves) {
    clearCurves();
    const positions = [];
    for (const { points, closed } of curves ?? []) {
      const count = closed ? points.length : points.length - 1;
      for (let i = 0; i < count; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    if (positions.length) {
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(positions);
      lines = new LineSegments2(geometry, material);
      lines.renderOrder = CURVE_RENDER_ORDER;
      lines.frustumCulled = false;
      lines.raycast = () => false;
      lines.userData.isDecor = true;
      lines.userData.isIntersectionPreview = true;
      syncResolution();
      scene.add(lines);
    }
    render();
  }

  syncGhosts();
  render();
  const timer = setInterval(() => {
    syncGhosts();
    if (lines) {
      syncResolution();
      lines.visible = !lines.visible;
    }
    render();
  }, BLINK_PERIOD_MS);

  function dispose() {
    clearInterval(timer);
    clearCurves();
    material.dispose();
    ghosts.forEach(({ restore }) => restore());
    ghosts.clear();
    render();
  }

  return { setCurves, dispose };
}
