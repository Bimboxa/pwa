import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Vector2,
} from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";

// Preview of « Ouverture rectangulaire » in the 3D scene: the box that will
// be carved — its rectangle on the face, veiled, and its edges going into
// the material — pulsing over everything like a detection waiting for Espace
// in the 2D editor (same neon green and 0.8 s pulse as
// annotationIntersection/js/createIntersectionPreview).
const COLOR = "#00ff00";
const EDGE_WIDTH_PX = 3;
const VEIL_OPACITY = 0.18;
const PULSE_PERIOD_MS = 800;
const PULSE_MIN_OPACITY = 0.4;
const RENDER_ORDER = 10000;

// Corner index pairs: the rectangle, its back twin, the four depth edges.
const RING = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
];

// sceneManager: the SceneManager of the active editor.
// → { update(box | null), dispose() } — box: computeRectOpeningBox result.
export default function createRectOpeningPreview({ sceneManager }) {
  const { scene, renderer } = sceneManager;
  const render = () => sceneManager.renderScene?.();

  const lineMaterial = new LineMaterial({
    color: COLOR,
    linewidth: EDGE_WIDTH_PX,
    resolution: new Vector2(1, 1),
    worldUnits: false,
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const lines = new LineSegments2(new LineSegmentsGeometry(), lineMaterial);

  const veilGeometry = new BufferGeometry();
  veilGeometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(12), 3)
  );
  veilGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  const veilMaterial = new MeshBasicMaterial({
    color: COLOR,
    transparent: true,
    opacity: VEIL_OPACITY,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
  const veil = new Mesh(veilGeometry, veilMaterial);

  for (const object of [veil, lines]) {
    object.renderOrder = RENDER_ORDER;
    object.frustumCulled = false;
    object.raycast = () => false;
    object.userData.isDecor = true;
    object.visible = false;
    scene.add(object);
  }

  function syncResolution() {
    const canvas = renderer?.domElement;
    lineMaterial.resolution.set(
      canvas?.clientWidth || 1,
      canvas?.clientHeight || 1
    );
  }

  function update(box) {
    if (!box) {
      if (lines.visible) {
        lines.visible = false;
        veil.visible = false;
        render();
      }
      return;
    }
    const { corners, backCorners } = box;
    const positions = [];
    const push = (a, b) => positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    RING.forEach(([i, j]) => push(corners[i], corners[j]));
    RING.forEach(([i, j]) => push(backCorners[i], backCorners[j]));
    corners.forEach((corner, i) => push(corner, backCorners[i]));
    // A fresh geometry: setPositions on a used one keeps its instance count.
    lines.geometry.dispose();
    lines.geometry = new LineSegmentsGeometry();
    lines.geometry.setPositions(positions);

    const veilPositions = veilGeometry.getAttribute("position");
    corners.forEach((corner, i) =>
      veilPositions.setXYZ(i, corner.x, corner.y, corner.z)
    );
    veilPositions.needsUpdate = true;

    lines.visible = true;
    veil.visible = true;
    syncResolution();
    render();
  }

  // Smooth pulse (ease-in-out, like the CSS keyframes of the 2D detection).
  const start = performance.now();
  let frame = requestAnimationFrame(function animate(now) {
    frame = requestAnimationFrame(animate);
    if (!lines.visible) return;
    const phase = ((now - start) % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
    const wave = (1 + Math.cos(2 * Math.PI * phase)) / 2;
    lineMaterial.opacity = PULSE_MIN_OPACITY + (1 - PULSE_MIN_OPACITY) * wave;
    syncResolution();
    render();
  });

  function dispose() {
    cancelAnimationFrame(frame);
    lines.removeFromParent();
    veil.removeFromParent();
    lines.geometry.dispose();
    veilGeometry.dispose();
    lineMaterial.dispose();
    veilMaterial.dispose();
    render();
  }

  return { update, dispose };
}
