import { useEffect, useRef } from "react";

import { useStore } from "react-redux";
import { Raycaster, Vector2, Vector3 } from "three";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import {
  findClosestEdgeToCursor,
  findClosestVertexToCursor,
} from "Features/threedEditor/js/utilsAnnotationsManager/subSelectionHelpers";
import getBaseMapNormalWorld from "Features/threedDrawing/utils/getBaseMapNormalWorld";
import {
  deepHide,
  deepShow,
} from "Features/threedDrawing/utils/deepVisibility";
import getAxisDragValue from "Features/threedExtrude/utils/getAxisDragValue";
import commitPointsOffsetsService from "Features/threedVertexOffset/services/commitPointsOffsetsService";

import buildTransientOffsetMesh from "../services/buildTransientOffsetMesh";
import {
  setVertexDragGestureActive,
  setVertexDragGrabTest,
  setVertexDragOverlay,
} from "../services/vertexDragGestureStore";
import getVertexDragTargets from "../utils/getVertexDragTargets";

// Same click / drag threshold as MainThreedEditor: under it the gesture is a
// plain click (selection), over it a height drag — never both.
const DRAG_THRESHOLD_PX = 5;
const VERTEX_PICK_PX = 12;
const EDGE_PICK_PX = 8;
// The ghost is dropped at the latest this long after the commit, should the
// rebuilt object never be announced.
const GHOST_HOLD_MS = 3000;

function roundCm(value) {
  return Math.round(value * 100) / 100;
}

function roundTenthMm(value) {
  return Math.round(value * 1e4) / 1e4;
}

function disposeObject(obj) {
  if (!obj) return;
  obj.parent?.remove(obj);
  obj.traverse?.((child) => {
    child.geometry?.dispose?.();
    if (Array.isArray(child.material)) {
      child.material.forEach((m) => m.dispose?.());
    } else {
      child.material?.dispose?.();
    }
  });
}

const hasGuideRamp = (annotation) =>
  (annotation?.guideLines || []).some((g) => g?.points?.length >= 2);

// Press-drag of the sub-selected vertices / edges of the selected POLYGON in
// the 3D editor: changes their height (`offsetTop`) along the base map
// normal.
//
// - pointerdown (left button, alone or with Shift, no tool mode) on a vertex or an
//   edge that is ALREADY sub-selected (click, Shift+click for several): the
//   camera controls are held. Requiring the sub-selection keeps a plain
//   orbit started on the annotation from moving anything.
// - under the drag threshold nothing happens: the pointerup is the usual
//   click (handled by MainThreedEditor).
// - over it, every sub-selected element moves by ONE delta (a vertex: its
//   point; an edge: both ends, slope kept; an isoHeight segment drags its
//   other end along — getVertexDragTargets). The real object is hidden behind
//   a ghost rebuilt at each centimetre; a chip shows the delta.
// - pointerup: one write (commitPointsOffsetsService) = one undo step. The
//   ghost stays until the rebuilt object is announced.
// - Escape / pointercancel: nothing is written.
//
// Inner points and inner lines are covered: they are vertexRefs / edgeRefs of
// the annotation object. A polygon whose heights are derived (slope guide
// line) is not draggable.
//
//   getIsBlocked(): true while another tool owns the pointer.
//   getSoloAnnotationId(): the single selected annotation, else null.
//   canEditAnnotation(id): edit permission.
//   onDragStart(): the elements start moving — the caller hides its fixed
//     vertex / edge helpers (they would stay behind while the ghost moves).
//   onDragCancel(): nothing was written, the helpers can come back. After a
//     commit the caller re-places them on the rebuilt object itself.
export default function useVertexDragPointerHandlers({
  rendererIsReady,
  enabled,
  getIsBlocked,
  getSoloAnnotationId,
  canEditAnnotation,
  onDragStart,
  onDragCancel,
}) {
  const store = useStore();

  const paramsRef = useRef(null);
  paramsRef.current = {
    getIsBlocked,
    getSoloAnnotationId,
    canEditAnnotation,
    onDragStart,
    onDragCancel,
  };

  useEffect(() => {
    if (!rendererIsReady || !enabled) return;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    const annotationsManager = sceneManager?.annotationsManager;
    if (!sceneManager || !dom || !annotationsManager) return;

    const raycaster = new Raycaster();
    const mouse = new Vector2();
    let drag = null;
    let rafId = null;
    // Ghosts kept after a commit: annotationId -> { ghost, object, timer }.
    const held = new Map();

    const render = () => sceneManager.renderScene?.();

    function setRayFromEvent(e) {
      const rect = dom.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, sceneManager.camera);
      return rect;
    }

    function releaseHeld(annotationId) {
      const entry = held.get(annotationId);
      if (!entry) return;
      held.delete(annotationId);
      clearTimeout(entry.timer);
      disposeObject(entry.ghost);
      // No rebuild came (nothing changed): the hidden object is still ours.
      const current = annotationsManager.annotationsObjectsMap?.[annotationId];
      if (current === entry.object) deepShow(entry.object);
      render();
    }

    const unsubscribeReady = annotationsManager.subscribeAnnotationReady?.(
      (ids) => {
        for (const id of ids || []) releaseHeld(id);
      }
    );

    function restoreControls() {
      const controls = sceneManager.controlsManager?.orbitControls;
      if (controls && drag?.prevControlsEnabled) controls.enabled = true;
    }

    function removeWindowListeners() {
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerCancel);
      window.removeEventListener("keydown", onWindowKeyDown, true);
    }

    // Ends the gesture without writing: the real object is shown again.
    function cancelDrag() {
      if (!drag) return;
      if (rafId != null) cancelAnimationFrame(rafId);
      rafId = null;
      restoreControls();
      removeWindowListeners();
      if (drag.moved) {
        disposeObject(drag.ghost);
        deepShow(drag.object);
        dom.style.cursor = "";
        setVertexDragOverlay(null);
        paramsRef.current.onDragCancel?.();
        render();
      }
      drag = null;
      setVertexDragGestureActive(false);
    }

    function rebuildGhost() {
      rafId = null;
      if (!drag?.moved) return;
      const offsetsByPointId = {};
      for (const [pointId, base] of drag.targets) {
        offsetsByPointId[pointId] = {
          offsetTop: roundTenthMm(base + drag.delta),
        };
      }
      const ghost = buildTransientOffsetMesh({
        editor,
        annotationId: drag.annotationId,
        offsetsByPointId,
      });
      disposeObject(drag.ghost);
      drag.ghost = ghost;
      if (ghost) drag.parent.add(ghost);
      render();
    }

    function startMoving() {
      // A ghost of a previous drag still held on this annotation: the object
      // under it is the rebuilt one or about to be — drop the ghost first.
      releaseHeld(drag.annotationId);
      const object =
        annotationsManager.annotationsObjectsMap?.[drag.annotationId];
      if (!object?.parent) return false;
      drag.object = object;
      drag.parent = object.parent;
      drag.axis = getBaseMapNormalWorld(object);
      drag.moved = true;
      setVertexDragGestureActive(true);
      deepHide(object);
      paramsRef.current.onDragStart?.();
      dom.style.cursor = "ns-resize";
      return true;
    }

    // What a pointerdown at `e` grabs: { annotationId, object, anchorLocal,
    // targets, cursor } or null. No side effect (also the grab test asked by
    // the Shift lasso). Shift is allowed: on a sub-selected element it drags
    // like a plain press, the lasso stands down.
    function resolveGrab(e) {
      if (e.button !== 0) return null;
      if (e.ctrlKey || e.metaKey || e.altKey) return null;
      const params = paramsRef.current;
      if (params.getIsBlocked?.()) return null;
      const annotationId = params.getSoloAnnotationId?.();
      if (!annotationId) return null;

      const sub = store.getState().threedEditor.subSelection;
      if (sub?.annotationId !== annotationId || !sub.items?.length) return null;
      const object = annotationsManager.annotationsObjectsMap?.[annotationId];
      const refs = object?.userData?.vertexRefs;
      if (!refs?.length) return null;
      const source = annotationsManager.getAnnotationSource?.(annotationId);
      if (source?.type !== "POLYGON" || source.isMesh3d) return null;
      if (hasGuideRamp(source)) return null;
      if (params.canEditAnnotation && !params.canEditAnnotation(annotationId))
        return null;

      const rect = setRayFromEvent(e);
      if (!rect) return null;
      const cursor = { x: e.clientX, y: e.clientY };
      const camera = sceneManager.camera;
      // The element under the cursor must be one of the sub-selected ones.
      const isSelected = (kind, pointIds) =>
        sub.items.some(
          (item) =>
            item.kind === kind &&
            item.pointIds.length === pointIds.length &&
            pointIds.every((id) => item.pointIds.includes(id))
        );
      let anchorLocal = null;
      const vertexHit = findClosestVertexToCursor(
        object,
        cursor,
        camera,
        rect,
        VERTEX_PICK_PX
      );
      if (vertexHit) {
        const ref = refs[vertexHit.index];
        if (!isSelected("VERTEX", [ref.pointId])) return null;
        anchorLocal = ref.position;
      } else {
        const edgeHit = findClosestEdgeToCursor(
          object,
          cursor,
          camera,
          rect,
          EDGE_PICK_PX
        );
        if (!edgeHit) return null;
        const a = refs[edgeHit.indexA];
        const b = refs[edgeHit.indexB];
        if (!isSelected("EDGE", [a.pointId, b.pointId])) return null;
        anchorLocal = {
          x: (a.position.x + b.position.x) / 2,
          y: (a.position.y + b.position.y) / 2,
          z: (a.position.z + b.position.z) / 2,
        };
      }

      const targets = getVertexDragTargets({
        annotation: source,
        items: sub.items,
      });
      if (targets.size === 0) return null;
      return { annotationId, object, anchorLocal, targets, cursor };
    }

    function onPointerDown(e) {
      if (drag) return;
      const grab = resolveGrab(e);
      if (!grab) return;
      const { annotationId, object, anchorLocal, targets, cursor } = grab;

      // Hold the camera for the whole gesture; a plain click releases it
      // untouched on pointerup.
      const controls = sceneManager.controlsManager?.orbitControls;
      const prevControlsEnabled = controls?.enabled ?? true;
      if (controls) controls.enabled = false;

      drag = {
        annotationId,
        targets,
        anchor: object.localToWorld(
          new Vector3(anchorLocal.x, anchorLocal.y, anchorLocal.z)
        ),
        startClient: cursor,
        prevControlsEnabled,
        moved: false,
        // Set by startMoving.
        object: null,
        parent: null,
        axis: null,
        startRaw: null,
        delta: 0,
        ghost: null,
      };
      window.addEventListener("pointermove", onWindowPointerMove);
      window.addEventListener("pointerup", onWindowPointerUp);
      window.addEventListener("pointercancel", onWindowPointerCancel);
      window.addEventListener("keydown", onWindowKeyDown, true);
    }

    function onWindowPointerMove(e) {
      if (!drag) return;
      if (!drag.moved) {
        const dx = Math.abs(e.clientX - drag.startClient.x);
        const dy = Math.abs(e.clientY - drag.startClient.y);
        if (dx <= DRAG_THRESHOLD_PX && dy <= DRAG_THRESHOLD_PX) return;
        if (!startMoving()) {
          cancelDrag();
          return;
        }
      }
      const rect = setRayFromEvent(e);
      if (!rect) return;
      const raw = getAxisDragValue({
        ray: raycaster.ray,
        anchor: drag.anchor,
        axis: drag.axis,
      });
      // View along the axis: keep the last value.
      if (raw == null) return;
      // The first sample is the reference: the grab point is not exactly on
      // the anchor, the height must not jump when the drag starts.
      if (drag.startRaw == null) drag.startRaw = raw;
      const delta = roundCm(raw - drag.startRaw);
      setVertexDragOverlay({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        label: `${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(2)} m`,
      });
      if (delta === drag.delta && drag.ghost) return;
      drag.delta = delta;
      if (rafId == null) rafId = requestAnimationFrame(rebuildGhost);
    }

    async function onWindowPointerUp() {
      if (!drag) return;
      if (!drag.moved || drag.delta === 0) {
        // Plain click, or a drag back to the start: nothing to write.
        cancelDrag();
        return;
      }
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rebuildGhost();
      }
      const done = drag;
      restoreControls();
      removeWindowListeners();
      drag = null;
      dom.style.cursor = "";
      setVertexDragOverlay(null);

      const offsetsByPointId = {};
      for (const [pointId, base] of done.targets) {
        offsetsByPointId[pointId] = {
          offsetTop: roundTenthMm(base + done.delta),
        };
      }
      // The ghost stands in for the real object until its rebuild.
      held.set(done.annotationId, {
        ghost: done.ghost,
        object: done.object,
        timer: setTimeout(() => releaseHeld(done.annotationId), GHOST_HOLD_MS),
      });
      // Released after the canvas-level pointerup listeners have run.
      setVertexDragGestureActive(false);
      try {
        const written = await commitPointsOffsetsService({
          annotationId: done.annotationId,
          offsetsByPointId,
        });
        if (!written) {
          releaseHeld(done.annotationId);
          paramsRef.current.onDragCancel?.();
        }
      } catch (err) {
        console.error("[threedVertexDrag] commit failed", err);
        releaseHeld(done.annotationId);
        paramsRef.current.onDragCancel?.();
      }
    }

    function onWindowPointerCancel() {
      cancelDrag();
    }

    function onWindowKeyDown(e) {
      if (e.key !== "Escape" || !drag?.moved) return;
      e.preventDefault();
      e.stopPropagation();
      cancelDrag();
    }

    // Capture phase: the hit-test runs before the camera controls' own
    // pointerdown work (disabling the controls is what keeps the camera
    // still — see useMesh3dLabelDragHandlers).
    dom.addEventListener("pointerdown", onPointerDown, true);
    setVertexDragGrabTest((e) => Boolean(resolveGrab(e)));
    return () => {
      dom.removeEventListener("pointerdown", onPointerDown, true);
      setVertexDragGrabTest(null);
      cancelDrag();
      unsubscribeReady?.();
      for (const id of [...held.keys()]) releaseHeld(id);
      setVertexDragOverlay(null);
    };
  }, [rendererIsReady, enabled, store]);
}
