import { Vector2 } from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

// Preview of « Intersection » in the 3D scene: the annotations taking part
// turn see-through for the time of the tool, and the crossing curve pulses
// over them like a detection waiting for Espace in the 2D editor
// (TransientDetectedPolygonLayer, BadgeSpaceCommit): same neon green, same
// smooth 0.8 s pulse between full and 40 % opacity.

// The annotations keep this share of their opacity.
const GHOST_OPACITY_RATIO = 0.25;
const CURVE_COLOR = "#00ff00";
const CURVE_WIDTH_PX = 3;
const PULSE_PERIOD_MS = 800;
const PULSE_MIN_OPACITY = 0.4;
// The scene rebuilds an object now and then: the see-through look is put
// back on it at this pace.
const GHOST_SYNC_MS = 400;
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
    color: CURVE_COLOR,
    linewidth: CURVE_WIDTH_PX,
    resolution: new Vector2(1, 1),
    worldUnits: false,
    // Drawn in the transparent pass — after the see-through annotations,
    // whatever the depth.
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
    if (syncGhosts() && !lines) render();
  }, GHOST_SYNC_MS);

  // Smooth pulse (ease-in-out, like the CSS keyframes of the 2D detection).
  const start = performance.now();
  let frame = requestAnimationFrame(function animate(now) {
    frame = requestAnimationFrame(animate);
    if (!lines) return;
    const phase = ((now - start) % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
    const wave = (1 + Math.cos(2 * Math.PI * phase)) / 2;
    material.opacity = PULSE_MIN_OPACITY + (1 - PULSE_MIN_OPACITY) * wave;
    syncResolution();
    render();
  });

  function dispose() {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    clearCurves();
    material.dispose();
    ghosts.forEach(({ restore }) => restore());
    ghosts.clear();
    render();
  }

  return { setCurves, dispose };
}
