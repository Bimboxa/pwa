import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import { setToaster } from "Features/layout/layoutSlice";
import {
  appendRectOpeningEditChar,
  backspaceRectOpeningEdit,
  cancelRectOpeningEdit,
  commitRectOpeningEdit,
  cycleRectOpeningAnchor,
  cycleRectOpeningNormalAxis,
  selectRectOpening,
  startRectOpeningEdit,
  stopRectOpening,
  toggleRectOpeningRotated,
} from "../rectOpeningSlice";

import isEditableTarget from "Features/commandsToolbar/utils/isEditableTarget";
import usePrepareScene3dPicking from "Features/scene3d/hooks/usePrepareScene3dPicking";
import intersectScene3d from "Features/scene3d/services/intersectScene3d";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import computeSnapTarget from "Features/threedDrawing/utils/computeSnapTarget";
import { getPlaneHitNormal } from "Features/threedDrawing/utils/getEdgeSnapFrame";
import intersectAnnotationFace, {
  buildFacePlaneHit,
} from "Features/threedDrawing/utils/intersectAnnotationFace";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";

import createRectOpeningPreview from "../js/createRectOpeningPreview";
import carveRectOpeningService from "../services/carveRectOpeningService";
import computeRectOpeningBox from "../utils/computeRectOpeningBox";

const COLOR_BY_KIND = {
  VERTEX: "#ff2d8d",
  EDGE: "#2e7d32",
  PLANE: "#1565c0",
  FACE: "#1565c0",
  SCAN: "#1565c0",
  GRID: "#6d4c41",
};

const SNAP_CIRCLE_RADIUS_PX = 9;
const SNAP_CIRCLE_STROKE_PX = 2;
const ANCHOR_DOT_RADIUS_PX = 4.5;
const ANCHOR_COLOR = "#ff0000";
// A press that moves further than this is a camera orbit, not a click.
const DRAG_THRESHOLD_PX = 4;

const EDIT_FIELD_BY_LETTER = { l: "width", h: "height", p: "depth" };
const ACTION_BY_LETTER = {
  r: toggleRectOpeningRotated,
  n: cycleRectOpeningNormalAxis,
  a: cycleRectOpeningAnchor,
};

const plural = (count, one, many) => (count > 1 ? many : one);

// 3D tool of « Ouverture rectangulaire », mounted while rectOpeningSlice is
// active.
// - pointer move: the point under the cursor, resolved like the first point
//   of a 3D drawing (computeSnapTarget — vertex → edge → scan → ground grid
//   node → the surface under the cursor; same cascade as
//   BlankBaseMapPlacementOverlayThreed). The opening is held there by its
//   anchor (red dot), in the plane of the face detected under the cursor —
//   or normal to a user axis — and its box pulses in neon green
//   (createRectOpeningPreview).
// - L / H / P then a value (metres) and Enter: width, height, depth.
//   R: quarter turn. N: plane (Auto → Z → X → Y). A: anchor.
// - click (no drag), Space or Enter: carves the box out of every annotation
//   it goes through (carveRectOpeningService) — the tool stays armed for the
//   next opening.
// - Escape: drops the value being typed, else exits the tool.
export default function RectOpeningOverlayThreed() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const { active, width, height, depth, rotated, anchor, normalAxis } =
    useSelector(selectRectOpening);
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  const preferredBaseMapId = useDrawingPreferredBaseMapId();

  const { findNearestSnap } = useVertexSnap({ active });
  // The opening can be posed on the scan base maps, like the first point of
  // a line.
  usePrepareScene3dPicking(active);

  // Latest values for the listeners (attached once per activation).
  const liveRef = useRef(null);
  liveRef.current = { preferredBaseMapId };
  const refreshRef = useRef(null);
  const snapCircleRef = useRef(null);
  const anchorDotRef = useRef(null);

  // effects — preview, pointer, keys

  useEffect(() => {
    if (!active) return undefined;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    const camera = sceneManager?.camera;
    if (!dom || !camera || !sceneManager?.scene) return undefined;

    const preview = createRectOpeningPreview({ sceneManager });

    const ndc = new Vector2();
    const raycaster = new Raycaster();
    const horizontalPlane = new Plane();
    const planePoint = new Vector3();
    const anchorPoint = new Vector3();
    const viewDirection = new Vector3();
    const UP = new Vector3(0, 1, 0);

    let hasPointer = false;
    let lastRect = null;
    // { snap, surface } under the cursor
    let lastTarget = null;
    let lastBox = null;
    let downPos = null;
    let isDragging = false;
    let busy = false;
    let disposed = false;

    const toast = (message, severity) =>
      dispatch(
        setToaster({ message, severity, isError: severity === "error" })
      );

    // Surface under the cursor, the nearest first: a base map plane, the
    // face of an annotation, a scan base map.
    function intersectSurface(mNdc, userAxes, snapAxes) {
      const planHit = intersectBaseMapPlane(editor, mNdc, camera, {
        preferredBaseMapId: liveRef.current.preferredBaseMapId,
        axes: snapAxes,
      });
      let best = planHit;
      let bestDistance = planHit
        ? camera.position.distanceTo(planHit.position)
        : Infinity;
      // A sheet lying on the plan is coplanar with it: the face wins within
      // the tolerance.
      const faceHit = intersectAnnotationFace(editor, mNdc, camera, {
        axes: userAxes,
      });
      if (faceHit && faceHit.distance <= bestDistance + 2e-3) {
        best = faceHit;
        bestDistance = faceHit.distance;
      }
      const scanHit = intersectScene3d(editor, mNdc, camera);
      if (scanHit?.isPending) return scanHit;
      if (scanHit && scanHit.distance < bestDistance) {
        best = {
          ...buildFacePlaneHit(
            scanHit.position,
            scanHit.normal,
            { baseMapId: scanHit.baseMapId, distance: scanHit.distance },
            Math.max(0.5, scanHit.distance * 0.04)
          ),
          isFace: false,
          isScan: true,
        };
      }
      return best;
    }

    function computeTarget(canvasSize) {
      const threed = store.getState().threedEditor;
      const userAxes = getUserAxesWorldDirections(threed.axesSettings.yawDeg);
      const snapAxes = userAxes.map((a) => ({ key: a.key, dir: a.dir }));
      const surface = intersectSurface(ndc, userAxes, snapAxes);
      const snap = computeSnapTarget({
        mouseNdc: ndc,
        camera,
        canvasSize,
        lastVertex: undefined,
        inProgressPolyline: [],
        findNearestVertex: (mNdc, cam, sz, options) =>
          findNearestSnap(mNdc, cam, sz, undefined, options),
        findNearestEdge: (mNdc, cam, sz, options) =>
          findNearestEdgeSnap(
            getMeshAdjacency(),
            mNdc,
            cam,
            sz,
            undefined,
            options
          ),
        intersectPlane: () => surface,
        alignAdjacency: getMeshAdjacency(),
        axes: snapAxes,
        findGridNode: (mNdc, cam, sz) =>
          sceneManager.groundGridManager?.findSnap?.(mNdc, cam, sz) ?? null,
      });
      if (snap?.position) return { snap, surface };
      // A scan still being prepared: no target rather than a point behind it.
      if (surface?.isPending) return null;

      // Off every surface: a free point on the horizontal plane of the user
      // frame origin.
      const [ox, oy, oz] = threed.axesSettings.origin ?? [0, 0, 0];
      anchorPoint.set(ox, oy, oz);
      raycaster.setFromCamera(ndc, camera);
      horizontalPlane.setFromNormalAndCoplanarPoint(UP, anchorPoint);
      if (raycaster.ray.intersectPlane(horizontalPlane, planePoint)) {
        return {
          snap: { position: planePoint.clone(), kind: "FREE" },
          surface: null,
        };
      }
      return null;
    }

    function computeBox() {
      if (!hasPointer || !lastTarget?.snap?.position) return null;
      const { snap, surface } = lastTarget;
      const state = store.getState();
      const params = state.rectOpening;
      const hasPlane = surface && !surface.isPending;
      camera.getWorldDirection(viewDirection);
      return computeRectOpeningBox({
        position: snap.position,
        normal: hasPlane ? getPlaneHitNormal(surface) : null,
        normalAxis: params.normalAxis,
        userAxes: getUserAxesWorldDirections(
          state.threedEditor.axesSettings.yawDeg
        ),
        viewDirection,
        width: params.width,
        height: params.height,
        depth: params.depth,
        rotated: params.rotated,
        anchor: params.anchor,
      });
    }

    // Poses the preview, the anchor dot and the snap ring from the cursor
    // target and the current parameters.
    function refresh() {
      lastBox = computeBox();
      const circle = snapCircleRef.current;
      const dot = anchorDotRef.current;
      preview.update(lastBox);
      if (!lastBox) {
        if (circle) circle.style.display = "none";
        if (dot) dot.style.display = "none";
        return;
      }
      const rect = lastRect ?? dom.getBoundingClientRect();
      const { snap } = lastTarget;
      const projected = snap.position.clone().project(camera);
      const onScreen = projected.z >= -1 && projected.z <= 1;
      const x = ((projected.x + 1) / 2) * rect.width;
      const y = ((1 - projected.y) / 2) * rect.height;
      if (dot) {
        dot.setAttribute("cx", x);
        dot.setAttribute("cy", y);
        dot.style.display = onScreen ? "block" : "none";
      }
      if (circle) {
        const color = COLOR_BY_KIND[snap.kind];
        if (!onScreen || !color) {
          circle.style.display = "none";
        } else {
          circle.setAttribute("cx", x);
          circle.setAttribute("cy", y);
          circle.style.stroke = color;
          circle.style.display = "block";
        }
      }
    }
    refreshRef.current = refresh;

    async function commit() {
      if (busy || disposed) return;
      // A value being typed is applied first: the carve uses what is shown.
      if (store.getState().rectOpening.editing) {
        dispatch(commitRectOpeningEdit());
        lastBox = computeBox();
      }
      const box = lastBox;
      if (!box) return;
      busy = true;
      dom.style.cursor = "progress";
      try {
        const result = await carveRectOpeningService({ box, editor, dispatch });
        if (result.status !== "done") {
          toast("Ouverture impossible", "warning");
        } else if (result.count) {
          toast(
            `Ouverture creusée dans ${result.count} ${plural(result.count, "annotation", "annotations")} (Ctrl+Z pour annuler)`,
            "success"
          );
        } else if (result.skipped.HOST) {
          toast(
            "Ouverture impossible : l'annotation porte déjà des ouvertures (portes, fenêtres)",
            "warning"
          );
        } else if (result.skipped.FAILED) {
          toast(
            "Ouverture impossible sur cette annotation (géométrie non exploitable)",
            "warning"
          );
        } else {
          toast("L'ouverture ne traverse aucune annotation", "warning");
        }
      } catch (error) {
        console.error("[rectOpening] carve failed", error);
        toast("Ouverture impossible", "error");
      } finally {
        busy = false;
        if (!disposed) dom.style.cursor = "crosshair";
      }
    }

    function onPointerMove(e) {
      if (downPos) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
      }
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      lastRect = rect;
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      hasPointer = true;
      lastTarget = computeTarget({ width: rect.width, height: rect.height });
      refresh();
    }

    function onPointerLeave() {
      hasPointer = false;
      lastTarget = null;
      refresh();
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    }

    function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDragging;
      const hadDown = Boolean(downPos);
      downPos = null;
      isDragging = false;
      if (!hadDown || wasDrag) return;
      commit();
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A field / an open menu keeps its keys.
      if (isEditableTarget(e.target)) return;
      if (e.target?.closest?.('[role="listbox"], [role="menu"]')) return;
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const editing = Boolean(store.getState().rectOpening.editing);

      if (e.key === "Escape") {
        consume();
        dispatch(editing ? cancelRectOpeningEdit() : stopRectOpening());
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        consume();
        // The button just clicked would be activated by the keyup otherwise.
        if (document.activeElement?.tagName === "BUTTON") {
          document.activeElement.blur();
        }
        if (e.repeat) return;
        // Typing a value: the key validates it; the next one carves.
        if (editing) dispatch(commitRectOpeningEdit());
        else commit();
        return;
      }
      if (editing && e.key === "Backspace") {
        consume();
        dispatch(backspaceRectOpeningEdit());
        return;
      }
      if (e.key.length !== 1) return;
      if (editing && /[0-9.,]/.test(e.key)) {
        consume();
        dispatch(appendRectOpeningEditChar(e.key));
        return;
      }
      const letter = e.key.toLowerCase();
      const field = EDIT_FIELD_BY_LETTER[letter];
      const action = ACTION_BY_LETTER[letter];
      if (!field && !action) return;
      consume();
      if (e.repeat) return;
      if (field) {
        dispatch(startRectOpeningEdit(field));
        return;
      }
      if (editing) dispatch(commitRectOpeningEdit());
      dispatch(action());
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    // Capture phase, like the other 3D tool modes: the keys must reach this
    // mode before the window-scoped shortcuts of the other features.
    window.addEventListener("keydown", onKeyDown, true);
    const previousCursor = dom.style.cursor;
    dom.style.cursor = "crosshair";
    return () => {
      disposed = true;
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      dom.style.cursor = previousCursor;
      refreshRef.current = null;
      preview.dispose();
    };
    // the latest values are read through the store and liveRef
  }, [active, findNearestSnap, dispatch, store]);

  // effects — the preview follows the parameters and the user frame

  useEffect(() => {
    if (active) refreshRef.current?.();
  }, [active, width, height, depth, rotated, anchor, normalAxis, yawDeg]);

  // render

  if (!active) return null;

  return (
    <svg
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 5,
      }}
    >
      <circle
        ref={snapCircleRef}
        r={SNAP_CIRCLE_RADIUS_PX}
        strokeWidth={SNAP_CIRCLE_STROKE_PX}
        fill="none"
        style={{ display: "none" }}
      />
      <circle
        ref={anchorDotRef}
        r={ANCHOR_DOT_RADIUS_PX}
        fill={ANCHOR_COLOR}
        stroke="#ffffff"
        strokeWidth={1.5}
        style={{ display: "none" }}
      />
    </svg>
  );
}
