import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import { setDrawingArrowAxes } from "Features/threedEditor/threedEditorSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import { AXIS_COLORS } from "Features/threedEditor/constants/axesDisplay";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";

import DrawingLengthBadge from "Features/mapEditorGeneric/components/DrawingLengthBadge";
import computeArrowAxisMapping, {
  isSameArrowAxisMapping,
} from "Features/threedDrawing/utils/computeArrowAxisMapping";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import findNearestVertexInVerts from "Features/threedBaseMapMove/utils/findNearestVertexInVerts";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";
import { formatMoveBadge } from "Features/annotationTransform/utils/copyBuffer";
import { selectIsScaleFigureSelected } from "Features/scaleFigure/utils/scaleFigureSelection";

import useAnnotationsOnlyVertexSnap from "../hooks/useAnnotationsOnlyVertexSnap";
import computeAxisLockSnap from "../utils/computeAxisLockSnap";
import findObject3DGrabSnap from "../utils/findObject3DGrabSnap";
import {
  computeScaleFigureDelta,
  findScaleFigureGrabSnap,
  getScaleFigureFeetSnap,
  intersectScaleFigureGround,
  poseScaleFigure,
} from "../utils/scaleFigureGrab";
import {
  computeMoveDeltaLocal,
  poseCarriedAnnotations,
} from "../utils/applyMoveAnnotationsPose";
import {
  getGrabCopyCount,
  getGrabMoveLength,
  poseCopyGhosts,
} from "../services/moveCopyGhostsThreed";
import {
  setLastMoveAnnotationSnap,
  setMoveOverlayReplay,
  getMoveAnnotationGrab,
} from "../services/moveAnnotationSessionStore";

const COLOR_VERTEX = "#ff2d8d";
const COLOR_EDGE = "#2e7d32";
const COLOR_PLANE = "#1565c0";
const COLOR_CROSS = "#90a4ae";
const COLOR_FREE = "#000000";
// A node of the ground grid (« Grille » command): the grid's grey.
const COLOR_GRID = "#505a69";
// A plan hit within this distance (m) of the ground grid plane lies in it.
const GRID_PLANE_EPS_M = 5e-3;

const SNAP_CIRCLE_RADIUS_PX = 6;
const SNAP_CIRCLE_STROKE_PX = 2;

// Live overlay of the "Déplacer" (move annotation) tool — mirrors
// MoveBaseMapOverlayThreed. Grab phase: vertex snap on ANNOTATION geometry
// only (the first click must land on an annotation). Carry phase: the
// carried annotation roots follow the cursor in their base map's plane;
// drop targets snap on the target-only index (vertex, then edge), then a
// direct hit on a base map image plane (point + edge-parallel cross), then
// a camera-facing free plane through the grabbed point.
// Shift: ortho lock — the destination is locked on the user axis (X / Y / Z
// of the gizmo frame) through the grabbed point closest to the cursor, the
// snaps are ignored (2D parity), the axis line is drawn in its colour with
// the travelled length.
// Arrow keys (moveAnnotationMode.axisLock, set by the pointer handlers): the
// destination is locked on ONE user axis, the one of the pressed arrow
// (drawingMode.arrowAxes, published here from the camera). Unlike Shift, a
// vertex under the cursor still counts: the destination is its orthogonal
// projection on the axis (dashed leader from the vertex), as in 3D drawing.
// Typed buffer (grab.copyBuffer, `<distance>[*<copies>]`): a distance
// rescales the move along the current direction; « copie multiple » keeps
// the originals at their grab pose, the copy ghosts (moveCopyGhostsThreed)
// follow instead. The badge under the cursor shows the travelled distance
// (bold when typed), the copy count and the ↻ mark of « Recommencer à
// chaque clic » (slice `repeat`).
export default function MoveAnnotationOverlayThreed() {
  const store = useStore();
  const dispatch = useDispatch();
  const active = useSelector((s) => s.threedEditor.moveAnnotationMode.active);
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);

  const { findNearestSnap } = useAnnotationsOnlyVertexSnap({ active });

  const snapCircleRef = useRef(null);
  const crossARef = useRef(null);
  const crossBRef = useRef(null);
  const axisLineRef = useRef(null);
  const badgeRef = useRef(null);
  // Read inside the pointer handlers without re-attaching them.
  const yawDegRef = useRef(yawDeg);
  yawDegRef.current = yawDeg;

  // Arrow keys → user axes (computeArrowAxisMapping), from the camera
  // orientation: published to the store after each render, only when a
  // letter changes — same source as the 3D drawing lock, read by the pointer
  // handlers and the « Verrou d'axe » helper card.
  useEffect(() => {
    if (!active) return;
    const sceneManager = getActiveThreedEditor()?.sceneManager;
    if (!sceneManager?.addRenderListener) return;
    const userAxes = getUserAxesWorldDirections(yawDeg);
    let published = null;
    const publish = () => {
      const mapping = computeArrowAxisMapping(sceneManager.camera, userAxes);
      if (!mapping || isSameArrowAxisMapping(mapping, published)) return;
      published = mapping;
      dispatch(setDrawingArrowAxes(mapping));
    };
    publish();
    sceneManager.addRenderListener(publish);
    return () => sceneManager.removeRenderListener?.(publish);
  }, [active, yawDeg, dispatch]);

  // pointer-move: snap detection + hover marker + live annotations move
  useEffect(() => {
    if (!active) return;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    if (!dom || !camera) return;

    const ndc = new Vector2();
    const raycaster = new Raycaster();
    const freePlane = new Plane();
    const camDir = new Vector3();
    const freeHit = new Vector3();
    // Last pointer position: replayed when Shift is pressed / released
    // without a pointer move.
    let lastPointer = null;

    function toScreen(worldPos, rect) {
      const projected = worldPos.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      return {
        sx: ((projected.x + 1) / 2) * rect.width,
        sy: ((1 - projected.y) / 2) * rect.height,
      };
    }

    function colorOfSnap(snap) {
      if (snap.kind === "VERTEX") return COLOR_VERTEX;
      if (snap.kind === "EDGE") return COLOR_EDGE;
      if (snap.kind === "PLANE") return COLOR_PLANE;
      if (snap.kind === "GRID") return COLOR_GRID;
      if (snap.kind === "AXIS") return AXIS_COLORS[snap.axis] ?? COLOR_FREE;
      return COLOR_FREE;
    }

    function updateSnapCircle(snap, rect) {
      const circle = snapCircleRef.current;
      if (!circle) return;
      const screen = snap?.position ? toScreen(snap.position, rect) : null;
      if (!screen) {
        circle.style.display = "none";
        return;
      }
      circle.setAttribute("cx", screen.sx);
      circle.setAttribute("cy", screen.sy);
      circle.style.stroke = snap.alignFrom ? COLOR_VERTEX : colorOfSnap(snap);
      circle.style.display = "block";
    }

    // Cross helper of a PLANE hit: the two dashed lines through the point,
    // parallel to the plane's edges, ending on its borders.
    // Under an arrow-key lock: the leader from the vertex under the cursor
    // to its projection on the axis.
    function updateCross(snap, rect) {
      const show = snap?.kind === "PLANE" && snap.axisA && snap.axisB;
      const leader = snap?.alignFrom ? [snap.alignFrom, snap.position] : null;
      [
        [crossARef, leader ?? snap?.axisA, show || Boolean(leader)],
        [crossBRef, snap?.axisB, show],
      ].forEach(([ref, axis, show]) => {
        const el = ref.current;
        if (!el) return;
        const a = show ? toScreen(axis[0], rect) : null;
        const b = show ? toScreen(axis[1], rect) : null;
        if (!a || !b) {
          el.style.display = "none";
          return;
        }
        el.setAttribute("x1", a.sx);
        el.setAttribute("y1", a.sy);
        el.setAttribute("x2", b.sx);
        el.setAttribute("y2", b.sy);
        el.style.display = "block";
      });
    }

    // Shift ortho lock: the axis line from the grabbed point to the locked
    // destination, in the axis colour.
    function updateAxisLock(grab, snap, rect) {
      const line = axisLineRef.current;
      if (!line) return;
      const show = grab && snap?.kind === "AXIS";
      const a = show ? toScreen(grab.startWorld, rect) : null;
      const b = show ? toScreen(snap.position, rect) : null;
      if (!a || !b) {
        line.style.display = "none";
        return;
      }
      line.setAttribute("x1", a.sx);
      line.setAttribute("y1", a.sy);
      line.setAttribute("x2", b.sx);
      line.setAttribute("y2", b.sy);
      line.style.stroke = AXIS_COLORS[snap.axis] ?? COLOR_FREE;
      line.style.display = "block";
    }

    // Badge under the cursor while carrying: the travelled distance (the
    // typed one, bold / locked, or the live one) and the copy count, in the
    // axis colour under a Shift lock.
    function updateBadge(grab, snap, delta, rect) {
      const badge = badgeRef.current;
      if (!badge) return;
      const screen =
        grab && snap?.position ? toScreen(snap.position, rect) : null;
      if (!screen || !delta) {
        badge.hide?.();
        return;
      }
      const lengthM = Math.hypot(delta.x, delta.y, delta.z);
      const text = formatMoveBadge({
        lengthM,
        count: getGrabCopyCount(grab),
        axis: snap.kind === "AXIS" ? snap.axis : null,
        repeat: Boolean(
          store.getState().threedEditor.moveAnnotationMode.repeat
        ),
      });
      badge.update?.({
        x: screen.sx,
        y: screen.sy,
        text,
        locked: getGrabMoveLength(grab) != null,
        color: snap.kind === "AXIS" ? AXIS_COLORS[snap.axis] : undefined,
      });
    }

    function computeSnap(grab, shiftKey, canvasSize) {
      if (!grab) {
        // Grab phase: annotation vertices only — no base map plane
        // fallback, the first click must land on an annotation. An imported
        // 3D object out of the snap index (no « Accroche sur les sommets
        // (3D) ») is grabbed by a ray cast: a vertex of the hit triangle when
        // one is close, else the point under the cursor. The scale
        // figure (« Personnage ») is grabbed too, anywhere on its card.
        // Selected, it is what the tool carries, whatever the cursor is on.
        if (selectIsScaleFigureSelected(store.getState())) {
          const figureSnap = getScaleFigureFeetSnap(editor);
          if (figureSnap) return figureSnap;
        }
        return (
          findNearestSnap(ndc, camera, canvasSize, 12) ??
          findObject3DGrabSnap(
            editor,
            ndc,
            camera,
            raycaster,
            canvasSize,
            12
          ) ??
          findScaleFigureGrabSnap(editor, ndc, camera, raycaster)
        );
      }
      const arrowAxis =
        store.getState().threedEditor.moveAnnotationMode.axisLock;
      const lockedAxis = arrowAxis
        ? getUserAxesWorldDirections(yawDegRef.current).find(
            (a) => a.key === arrowAxis
          )
        : null;
      if (lockedAxis) {
        // A vertex under the cursor: its orthogonal projection on the axis.
        const vertex = findNearestVertexInVerts(
          grab.targetVerts,
          ndc,
          camera,
          canvasSize,
          12
        )?.position;
        if (vertex) {
          const t = vertex.clone().sub(grab.startWorld).dot(lockedAxis.dir);
          return {
            position: grab.startWorld
              .clone()
              .addScaledVector(lockedAxis.dir, t),
            kind: "AXIS",
            axis: arrowAxis,
            alignFrom: vertex.clone(),
          };
        }
        const lock = computeAxisLockSnap({
          mouseNdc: ndc,
          camera,
          canvasSize,
          origin: grab.startWorld,
          axes: [lockedAxis],
          raycaster,
        });
        if (lock)
          return { position: lock.position, kind: "AXIS", axis: lock.axis };
      }
      if (shiftKey) {
        const lock = computeAxisLockSnap({
          mouseNdc: ndc,
          camera,
          canvasSize,
          origin: grab.startWorld,
          axes: getUserAxesWorldDirections(yawDegRef.current),
          raycaster,
        });
        if (lock)
          return { position: lock.position, kind: "AXIS", axis: lock.axis };
      }
      // Carrying: search the target-only index built at grab time (the
      // carried roots are excluded, so their geometry never screens the
      // drop targets) — vertex first, then edge, then a base map plane.
      let snap =
        findNearestVertexInVerts(
          grab.targetVerts,
          ndc,
          camera,
          canvasSize,
          12
        ) ??
        findNearestEdgeSnap(grab.targetAdjacency, ndc, camera, canvasSize, 12);
      if (!snap) {
        // Cross arms along the user axes of the gizmo frame.
        const planeHit = intersectBaseMapPlane(editor, ndc, camera, {
          axes: getUserAxesWorldDirections(yawDegRef.current),
        });
        // Ground grid (« Grille » command, null while off): a node is a
        // target where the grid is what the cursor points at — nothing under
        // the cursor, or a plan lying in the grid plane.
        const gridSnap =
          editor.sceneManager?.groundGridManager?.findSnap(
            ndc,
            camera,
            canvasSize
          ) ?? null;
        if (
          gridSnap &&
          (!planeHit ||
            Math.abs(planeHit.position.y - gridSnap.position.y) <=
              GRID_PLANE_EPS_M)
        ) {
          snap = {
            position: gridSnap.position,
            kind: "GRID",
            ...(planeHit ? { baseMapId: planeHit.baseMapId } : {}),
          };
        } else if (planeHit) {
          snap = {
            position: planeHit.position,
            kind: "PLANE",
            baseMapId: planeHit.baseMapId,
            axisA: planeHit.axisA,
            axisB: planeHit.axisB,
          };
        }
      }
      // A free (unsnapped) cursor still moves the annotations: the drop
      // point slides on the camera-facing plane through the grabbed point.
      // The scale figure keeps its feet on its horizontal plane instead.
      if (!snap && grab.isScaleFigure) {
        raycaster.setFromCamera(ndc, camera);
        if (intersectScaleFigureGround(grab, raycaster, freeHit)) {
          snap = { position: freeHit.clone(), kind: "FREE" };
        }
      }
      if (!snap) {
        raycaster.setFromCamera(ndc, camera);
        camera.getWorldDirection(camDir);
        freePlane.setFromNormalAndCoplanarPoint(camDir, grab.startWorld);
        if (raycaster.ray.intersectPlane(freePlane, freeHit)) {
          snap = { position: freeHit.clone(), kind: "FREE" };
        }
      }
      return snap;
    }

    function update({ clientX, clientY, shiftKey }) {
      const rect = dom.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      const canvasSize = { width: rect.width, height: rect.height };

      const grab = getMoveAnnotationGrab();
      const snap = computeSnap(grab, shiftKey, canvasSize);

      setLastMoveAnnotationSnap(snap);
      updateSnapCircle(snap, rect);
      updateCross(grab ? snap : null, rect);
      updateAxisLock(grab, snap, rect);

      // Live move: the carried annotation roots (or, in copy mode, the copy
      // ghosts) follow so the grabbed point lands on the current target —
      // altitude included on a real snap, in the plane only on a free
      // cursor; a typed distance keeps the direction only.
      let delta = null;
      if (grab?.isScaleFigure && snap?.position) {
        // The scale figure: a world delta, no base map frame.
        delta = computeScaleFigureDelta(grab, snap.position, {
          lengthM: getGrabMoveLength(grab),
        });
        grab.lastDelta = delta;
        poseScaleFigure(editor, grab, delta);
      } else if (grab && snap?.position) {
        delta = computeMoveDeltaLocal(editor, grab, snap.position, {
          includeZ: snap.kind !== "FREE",
          lengthM: getGrabMoveLength(grab),
        });
        if (delta) {
          grab.lastDelta = delta;
          if (getGrabCopyCount(grab) > 0) poseCopyGhosts(grab, delta);
          else poseCarriedAnnotations(editor, grab, delta);
        }
      }
      updateBadge(grab, snap, delta, rect);
      editor.renderScene?.();
    }

    let lastShiftKey = false;

    function onPointerMove(e) {
      lastPointer = { clientX: e.clientX, clientY: e.clientY };
      lastShiftKey = e.shiftKey;
      update({ clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey });
    }

    // Replayed by the pointer handlers after a buffer change (typed distance
    // / copies): same pointer, same Shift state.
    setMoveOverlayReplay(() => {
      if (!lastPointer || !getMoveAnnotationGrab()) return;
      update({ ...lastPointer, shiftKey: lastShiftKey });
    });

    // Shift pressed / released with a still mouse: lock / unlock at once.
    function onShiftChange(e) {
      if (e.key !== "Shift" || e.repeat || !lastPointer) return;
      lastShiftKey = e.type === "keydown";
      if (!getMoveAnnotationGrab()) return;
      update({ ...lastPointer, shiftKey: lastShiftKey });
    }

    function onPointerLeave() {
      lastPointer = null;
      setLastMoveAnnotationSnap(null);
      if (snapCircleRef.current) snapCircleRef.current.style.display = "none";
      if (crossARef.current) crossARef.current.style.display = "none";
      if (crossBRef.current) crossBRef.current.style.display = "none";
      if (axisLineRef.current) axisLineRef.current.style.display = "none";
      badgeRef.current?.hide?.();
      editor.renderScene?.();
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("keydown", onShiftChange);
    window.addEventListener("keyup", onShiftChange);
    return () => {
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("keydown", onShiftChange);
      window.removeEventListener("keyup", onShiftChange);
      setMoveOverlayReplay(null);
      setLastMoveAnnotationSnap(null);
    };
  }, [active, findNearestSnap, store]);

  if (!active) return null;
  return (
    <>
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
        <line
          ref={crossARef}
          stroke={COLOR_CROSS}
          strokeWidth="1.5"
          strokeDasharray="5 4"
          style={{ display: "none" }}
        />
        <line
          ref={crossBRef}
          stroke={COLOR_CROSS}
          strokeWidth="1.5"
          strokeDasharray="5 4"
          style={{ display: "none" }}
        />
        <line
          ref={axisLineRef}
          strokeWidth="1.5"
          strokeDasharray="6 4"
          style={{ display: "none" }}
        />
        <circle
          ref={snapCircleRef}
          r={SNAP_CIRCLE_RADIUS_PX}
          strokeWidth={SNAP_CIRCLE_STROKE_PX}
          fill="none"
          style={{ display: "none" }}
        />
      </svg>
      <DrawingLengthBadge ref={badgeRef} />
    </>
  );
}
