import {
  CircleGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
} from "three";

import { buildObject3DModelWrap } from "../js/utilsAnnotationsManager/createObject3DAnnotation";
import createObject3DPlacementTargetResolver, {
  getObject3DPlacementLocalPose,
} from "../utils/resolveObject3DPlacementTarget";

// Mirrors useDrawingPointerHandlers / useMeshingPointerHandlers.
const DRAG_THRESHOLD_PX = 4;
// Same fluo green as the 2D auto-detection markers (TransientDetectedShapeLayer).
const FOOTPRINT_COLOR = 0x00ff00;
// Same fallback as getObject3DAnnotationRectanglePointsFromOnePoint (meters).
const FALLBACK_FOOTPRINT_M = 0.5;
// 2D detection markers blink opacity 0.4 → 1 → 0.4 over 1 s.
const BLINK_PERIOD_MS = 1000;
// Lift the footprint circle off the landing plane to avoid z-fighting.
const RING_LIFT_M = 0.01;
// Arrow-key rotation steps (degrees) — Shift = fine step.
const ROTATE_STEP_DEG = 10;
const ROTATE_FINE_STEP_DEG = 1;

// Mouse-follow placement of an OBJECT_3D template in the 3D editor: the GLB
// model + a blinking green footprint circle track the horizontal plane under
// the cursor (baseMap plane or horizontal face of an annotation mesh); a
// click reports the landing spot through `onCommit` and the mode stays
// active for repeated placement. Fully imperative — never touches React
// state per-frame (a MainThreedEditor re-render would rebuild the scene).
export default function createObject3DPlacementController({
  editor,
  sceneManager,
  dom,
  getObject3D,
  realisticShading,
  // Optional custom preview instead of the GLB of `getObject3D()` (block
  // instances, Features/blocks): { footprintRadius (meters), build() →
  // Object3D | null | Promise, expressed in the base-map-local frame (Z =
  // plane normal) }. Objects flagged `userData.sharedBlockResources` are
  // never disposed here.
  preview,
  // Optional point snap (block instances): () → { position: Vector3 } | null,
  // the vertex / edge / grid node under the cursor. The landing spot is then
  // that point, on the base map of the plane under the cursor.
  getSnap,
  onCommit,
  onCancel,
}) {
  const imagesManager = sceneManager.imagesManager;

  let disposed = false;
  let rafId = null;
  let lastEvent = null;
  let downPos = null;
  let dragging = false;

  // Current landing spot ({ host, xNorm, yNorm, offset } or null).
  let target = null;

  // In-placement rotation (degrees, 2D convention: clockwise on screen —
  // rendered as -deg around basemap-local Z, same as the committed renderer).
  let rotationDeg = 0;

  // ── preview scene objects ────────────────────────────────────────────────

  const object3D = preview ? null : getObject3D();
  const footprintRadius =
    preview?.footprintRadius > 0
      ? preview.footprintRadius
      : Math.max(
          object3D?.bbox?.width ?? FALLBACK_FOOTPRINT_M,
          object3D?.bbox?.depth ?? FALLBACK_FOOTPRINT_M
        ) / 2;

  const ringMaterial = new MeshBasicMaterial({
    color: FOOTPRINT_COLOR,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  const discMaterial = new MeshBasicMaterial({
    color: FOOTPRINT_COLOR,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  });
  const ring = new Mesh(
    new RingGeometry(footprintRadius * 0.92, footprintRadius, 48),
    ringMaterial
  );
  const disc = new Mesh(new CircleGeometry(footprintRadius, 48), discMaterial);
  ring.position.z = RING_LIFT_M;
  disc.position.z = RING_LIFT_M;

  // The preview group lives INSIDE the host baseMap's group (re-parented on
  // host change) so it inherits the baseMap/version transform exactly like a
  // committed annotation. Local frame: Z = plane normal.
  const previewGroup = new Group();
  // also keeps it out of the vertex snap index (useVertexSnap buildIndex)
  previewGroup.userData.isPlacementPreview = true;
  previewGroup.add(ring);
  previewGroup.add(disc);
  previewGroup.visible = false;

  // The preview must never catch its own picking rays.
  function stubRaycast(root) {
    root.traverse((obj) => {
      obj.raycast = () => {};
    });
  }
  stubRaycast(previewGroup);

  // GLB model loaded asynchronously; the footprint circle works meanwhile.
  (preview
    ? Promise.resolve(preview.build())
    : buildObject3DModelWrap(object3D, { realisticShading })
  ).then((modelWrap) => {
    if (disposed) {
      disposeObject(modelWrap);
      return;
    }
    if (!modelWrap) {
      // a custom preview may have nothing to show: the footprint is enough
      if (!preview) onCancel?.({ reason: "GLB_MISSING" });
      return;
    }
    stubRaycast(modelWrap);
    previewGroup.add(modelWrap);
  });

  const previousCursor = dom.style.cursor;
  dom.style.cursor = "crosshair";

  // ── landing-spot resolution ──────────────────────────────────────────────

  const resolvePlaneTarget = createObject3DPlacementTargetResolver({
    sceneManager,
    dom,
  });

  function resolveTarget(e) {
    const planeTarget = resolvePlaneTarget(e);
    const snap = getSnap?.();
    if (!snap?.position) return planeTarget;
    return (
      resolvePlaneTarget.atWorldPoint(snap.position, planeTarget?.host) ??
      planeTarget
    );
  }

  function updatePreviewPose() {
    const pose = target && getObject3DPlacementLocalPose(target, imagesManager);
    if (!pose) {
      previewGroup.visible = false;
      return;
    }
    if (previewGroup.parent !== pose.group) pose.group.add(previewGroup);
    previewGroup.position.set(pose.x, pose.y, pose.z);
    previewGroup.visible = true;
  }

  // ── rAF loop: blink + mouse-follow + continuous render ───────────────────
  // The scene renders on demand; the blink needs continuous frames while the
  // mode is active (same as WalkModeController owning its own loop).

  function tick(now) {
    if (disposed) return;
    const phase = 0.5 + 0.5 * Math.sin((2 * Math.PI * now) / BLINK_PERIOD_MS);
    ringMaterial.opacity = 0.4 + 0.6 * phase;
    if (lastEvent) {
      target = resolveTarget(lastEvent);
      updatePreviewPose();
      lastEvent = null;
    }
    editor.renderScene?.();
    rafId = requestAnimationFrame(tick);
  }
  rafId = requestAnimationFrame(tick);

  // ── pointer / key handlers ───────────────────────────────────────────────

  function onPointerDown(e) {
    if (e.button !== 0) return;
    downPos = { x: e.clientX, y: e.clientY };
    dragging = false;
  }

  function onPointerMove(e) {
    lastEvent = e;
    if (!downPos) return;
    const dx = Math.abs(e.clientX - downPos.x);
    const dy = Math.abs(e.clientY - downPos.y);
    if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) dragging = true;
  }

  function onPointerUp(e) {
    if (e.button !== 0) return;
    const wasDrag = dragging;
    downPos = null;
    dragging = false;
    if (wasDrag) return;
    // Resolve at the click position (the rAF may not have consumed the last
    // move yet, or the pointer may not have moved at all).
    target = resolveTarget(e);
    updatePreviewPose();
    if (!target) return;
    onCommit?.({
      hostBaseMap: target.host,
      xNorm: target.xNorm,
      yNorm: target.yNorm,
      offset: target.offset,
      rotationDeg: ((rotationDeg % 360) + 360) % 360,
    });
  }

  function onPointerLeave() {
    lastEvent = null;
    target = null;
    previewGroup.visible = false;
  }

  function applyRotation() {
    // Same sign convention as the committed renderer (createObject3DAnnotation):
    // SVG rotation is clockwise on screen → -deg around basemap-local Z.
    previewGroup.rotation.z = MathUtils.degToRad(-rotationDeg);
  }

  function onKeyDown(e) {
    // Never steal keys from form fields (e.g. a search input elsewhere).
    if (e.target?.closest?.("input, textarea, [contenteditable]")) return;
    if (e.key === "Escape") {
      onCancel?.({ reason: "ESCAPE" });
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const step = e.shiftKey ? ROTATE_FINE_STEP_DEG : ROTATE_STEP_DEG;
      rotationDeg += e.key === "ArrowRight" ? step : -step;
      applyRotation();
      return;
    }
    if (e.key === "r" || e.key === "R") {
      rotationDeg = 0;
      applyRotation();
    }
  }

  dom.addEventListener("pointerdown", onPointerDown);
  dom.addEventListener("pointermove", onPointerMove);
  dom.addEventListener("pointerup", onPointerUp);
  dom.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("keydown", onKeyDown);

  // ── teardown ─────────────────────────────────────────────────────────────

  function disposeObject(root) {
    root?.traverse?.((obj) => {
      // shared with a block prototype (BlocksManager): not ours to free
      if (obj.userData?.sharedBlockResources) return;
      obj.geometry?.dispose?.();
      const materials = Array.isArray(obj.material)
        ? obj.material
        : obj.material
          ? [obj.material]
          : [];
      materials.forEach((m) => m.dispose?.());
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    dom.removeEventListener("pointerdown", onPointerDown);
    dom.removeEventListener("pointermove", onPointerMove);
    dom.removeEventListener("pointerup", onPointerUp);
    dom.removeEventListener("pointerleave", onPointerLeave);
    window.removeEventListener("keydown", onKeyDown);
    previewGroup.parent?.remove(previewGroup);
    disposeObject(previewGroup);
    dom.style.cursor = previousCursor;
    editor.renderScene?.();
  }

  return { dispose };
}
