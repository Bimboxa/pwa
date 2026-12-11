import { useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Plane,
  Points,
  PointsMaterial,
  Raycaster,
  Vector2,
  Vector3,
} from "three";

import { setToaster } from "Features/layout/layoutSlice";
import {
  cycleRevolveAngleMode,
  getRevolveAngleDeg,
  selectRevolve,
  setRevolveAxisMode,
  setRevolveCustomAngleText,
  stopRevolve,
} from "../revolveSlice";

import { getRevolutionSegmentsPerCircle } from "Features/geometry/utils/circleSegmentation";
import usePrepareScene3dPicking from "Features/scene3d/hooks/usePrepareScene3dPicking";
import intersectScene3d from "Features/scene3d/services/intersectScene3d";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import useVertexSnap from "Features/threedDrawing/hooks/useVertexSnap";
import { getMeshAdjacency } from "Features/threedDrawing/services/meshGraphStore";
import computeSnapTarget from "Features/threedDrawing/utils/computeSnapTarget";
import {
  buildConnectedPolyline,
  disposeObject,
  getCanvasResolution,
  makeLineMaterial,
} from "Features/threedDrawing/utils/drawingOverlayLines";
import intersectAnnotationFace, {
  buildFacePlaneHit,
} from "Features/threedDrawing/utils/intersectAnnotationFace";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";

import commitRevolveService from "../services/commitRevolveService";
import loadRevolveProfileService from "../services/loadRevolveProfileService";
import {
  getRevolveSession,
  resetRevolveSession,
  setRevolveDirPoint,
  setRevolvePivot,
} from "../services/revolveSessionStore";
import buildRevolveMesh, {
  getRevolveSegments,
} from "../utils/buildRevolveMesh";

const COLOR_CANDIDATE = 0x39ff14;
const BLINK_PERIOD_MS = 800;
const SURFACE_OPACITY_MIN = 0.15;
const SURFACE_OPACITY_MAX = 0.6;
const RENDER_ORDER = 1003;

const COLOR_BY_KIND = {
  VERTEX: "#ff2d8d",
  EDGE: "#2e7d32",
  PLANE: "#1565c0",
  FACE: "#1565c0",
  SCAN: "#1565c0",
  GRID: "#6d4c41",
  FREE: "#000000",
};

const SNAP_CIRCLE_RADIUS_PX = 9;
const SNAP_CIRCLE_STROKE_PX = 2;
// A press that moves further than this is a camera orbit, not a click.
const DRAG_THRESHOLD_PX = 4;
// Two clicked points closer than this (metres) do not define a direction.
const MIN_AXIS_LENGTH_M = 1e-4;
const ANGLE_CHAR_RE = /^[0-9.,-]$/;

const isEditableTarget = (target) => {
  const tag = target?.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    Boolean(target?.isContentEditable) ||
    Boolean(target?.closest?.('[role="listbox"], [role="menu"]'))
  );
};

const toPlain = (v) => ({ x: v.x, y: v.y, z: v.z });
const noRaycast = () => {};

function markDecor(object) {
  object.raycast = noRaycast;
  object.frustumCulled = false;
  object.renderOrder = RENDER_ORDER;
  object.userData.isDecor = true;
  object.userData.isHoverOverlay = true;
}

// Triangles (fan per face — quads and triangles only) and face edges of a
// local mesh, as flat position arrays.
function getMeshPositions(mesh) {
  const triangles = [];
  const edges = [];
  const push = (target, index) => {
    const v = mesh.vertices[index];
    target.push(v.x, v.y, v.z);
  };
  for (const { loop } of mesh.faces) {
    for (let i = 1; i + 1 < loop.length; i += 1) {
      push(triangles, loop[0]);
      push(triangles, loop[i]);
      push(triangles, loop[i + 1]);
    }
    for (let i = 0; i < loop.length; i += 1) {
      push(edges, loop[i]);
      push(edges, loop[(i + 1) % loop.length]);
    }
  }
  return { triangles, edges };
}

// 3D interaction of the « Révolution » command (REVOLVE), mounted while
// revolveSlice is active. The profile is the POLYLINE the command was armed
// on (loadRevolveProfileService).
// - pointer move: the point under the cursor, resolved like the first point
//   of a 3D drawing (computeSnapTarget, same callbacks as
//   BlankBaseMapPlacementOverlayThreed), with the axis shown through it.
// - 1st click: a point of the axis. X / Y / Z pick the axis of the user
//   frame through it; A toggles « Autre », where a 2nd click gives the
//   direction.
// - once the axis is known, the candidate surface blinks in fluo green; it
//   follows the axis and the angle (R cycles 90 / 180 / 360 / « Autre », the
//   digits type the angle of « Autre »).
// - click (no drag), Space or Enter: the polyline becomes the surface
//   (commitRevolveService).
// - Escape: steps back (direction point → axis point → exits).
export default function RevolveOverlayThreed() {
  const dispatch = useDispatch();

  // strings

  const profileFailedS = "Cette ligne ne peut pas servir de profil";
  const commitFailedS = "La surface de révolution n'a pas pu être créée";
  const noCandidateS = "Aucune surface à créer avec cet axe et cet angle";

  // data

  const { active, annotationId, axisMode, angleMode, customAngleText } =
    useSelector(selectRevolve);
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  const axesOrigin = useSelector((s) => s.threedEditor.axesSettings.origin);
  const preferredBaseMapId = useDrawingPreferredBaseMapId();

  const { findNearestSnap } = useVertexSnap({ active });
  usePrepareScene3dPicking(active);

  // Latest values for the listeners (attached once per activation).
  const liveRef = useRef(null);
  liveRef.current = {
    axisMode,
    angleMode,
    customAngleText,
    yawDeg,
    axesOrigin,
    preferredBaseMapId,
  };
  const refreshRef = useRef(null);
  const snapCircleRef = useRef(null);
  // The first typed character replaces the angle of « Autre ».
  const freshAngleRef = useRef(true);

  // effects — profile, preview, pointer, keys

  useEffect(() => {
    if (!active || !annotationId) return undefined;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    const camera = sceneManager?.camera;
    const scene = sceneManager?.scene;
    if (!dom || !camera || !scene) return undefined;

    resetRevolveSession();
    freshAngleRef.current = true;

    const root = new Group();
    root.userData.isDecor = true;
    root.userData.isHoverOverlay = true;
    scene.add(root);

    const surfaceMaterial = new MeshBasicMaterial({
      color: COLOR_CANDIDATE,
      transparent: true,
      opacity: SURFACE_OPACITY_MAX,
      side: DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const edgesMaterial = new LineBasicMaterial({
      color: COLOR_CANDIDATE,
      transparent: true,
      toneMapped: false,
    });
    const pointsMaterial = new PointsMaterial({
      color: COLOR_CANDIDATE,
      size: 9,
      sizeAttenuation: false,
      depthTest: false,
      toneMapped: false,
    });

    const ndc = new Vector2();
    const raycaster = new Raycaster();
    const horizontalPlane = new Plane();
    const planePoint = new Vector3();
    const anchor = new Vector3();
    const UP = new Vector3(0, 1, 0);

    let disposed = false;
    // { annotation, metrics, baseMapGroup, profile, closed, extentM }
    let loaded = null;
    let hasPointer = false;
    let lastRect = null;
    // { snap, surface } under the cursor
    let lastTarget = null;
    let downPos = null;
    let isDragging = false;
    let committing = false;
    // candidate local mesh + what it was built from
    let candidate = null;
    let candidateSignature = "";
    let surfaceObjects = [];
    let guideObjects = [];
    let rafId = 0;

    loadRevolveProfileService({ annotationId, editor }).then((result) => {
      if (disposed) return;
      if (!result) {
        dispatch(setToaster({ message: profileFailedS, severity: "warning" }));
        dispatch(stopRevolve());
        return;
      }
      let extentM = 0;
      for (const p of result.profile) {
        for (const q of result.profile) {
          extentM = Math.max(
            extentM,
            Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
          );
        }
      }
      loaded = { ...result, extentM };
      refresh();
    });

    // Surface under the cursor, the nearest first: a base map plane, the
    // face of an annotation, a scan base map (same as the first point of a
    // 3D drawing).
    function intersectSurface(mNdc, userAxes, snapAxes) {
      const planHit = intersectBaseMapPlane(editor, mNdc, camera, {
        preferredBaseMapId: liveRef.current.preferredBaseMapId,
        axes: snapAxes,
      });
      let best = planHit;
      let bestDistance = planHit
        ? camera.position.distanceTo(planHit.position)
        : Infinity;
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
      const userAxes = getUserAxesWorldDirections(liveRef.current.yawDeg);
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

      const [ox, oy, oz] = liveRef.current.axesOrigin ?? [0, 0, 0];
      anchor.set(ox, oy, oz);
      raycaster.setFromCamera(ndc, camera);
      horizontalPlane.setFromNormalAndCoplanarPoint(UP, anchor);
      if (raycaster.ray.intersectPlane(horizontalPlane, planePoint)) {
        return {
          snap: { position: planePoint.clone(), kind: "FREE" },
          surface: null,
        };
      }
      return null;
    }

    // Unit world direction of the axis; null while a free axis still waits
    // for its second point.
    function getAxisDirWorld() {
      const live = liveRef.current;
      if (live.axisMode === "OTHER") {
        const { pivot, dirPoint } = getRevolveSession();
        if (!pivot || !dirPoint) return null;
        const dir = new Vector3(
          dirPoint.x - pivot.x,
          dirPoint.y - pivot.y,
          dirPoint.z - pivot.z
        );
        return dir.length() < MIN_AXIS_LENGTH_M ? null : dir.normalize();
      }
      const axis = getUserAxesWorldDirections(live.yawDeg).find(
        (a) => a.key === live.axisMode
      );
      return axis ? axis.dir.clone() : null;
    }

    function clearObjects(objects) {
      for (const object of objects) {
        root.remove(object);
        object.geometry?.dispose?.();
      }
    }

    function clearGuide() {
      for (const object of guideObjects) {
        root.remove(object);
        // The points material is shared and outlives the guide.
        if (object.material === pointsMaterial) object.geometry.dispose();
        else disposeObject(object);
      }
      guideObjects = [];
    }

    // The candidate surface, rebuilt only when what defines it changed.
    function updateCandidate() {
      const { pivot, dirPoint } = getRevolveSession();
      const live = liveRef.current;
      const dirWorld = pivot ? getAxisDirWorld() : null;
      const angleDeg = getRevolveAngleDeg(live);
      const segmentsPerCircle = getRevolutionSegmentsPerCircle();
      const signature =
        loaded && pivot && dirWorld && angleDeg
          ? JSON.stringify([
              pivot,
              live.axisMode === "OTHER" ? dirPoint : live.axisMode,
              live.yawDeg,
              angleDeg,
              segmentsPerCircle,
            ])
          : "";
      if (signature === candidateSignature) return;
      candidateSignature = signature;
      clearObjects(surfaceObjects);
      surfaceObjects = [];
      candidate = null;
      if (!signature) return;

      const { baseMapGroup, profile, closed } = loaded;
      baseMapGroup.updateWorldMatrix(true, false);
      const originLocal = baseMapGroup.worldToLocal(
        new Vector3(pivot.x, pivot.y, pivot.z)
      );
      const tipLocal = baseMapGroup.worldToLocal(
        new Vector3(pivot.x, pivot.y, pivot.z).add(dirWorld)
      );
      candidate = buildRevolveMesh({
        profile,
        closed,
        axisOrigin: toPlain(originLocal),
        axisDir: toPlain(tipLocal.sub(originLocal)),
        angleDeg,
        segments: getRevolveSegments({
          angleDeg,
          segmentsPerCircle,
          profileSegmentCount: closed ? profile.length : profile.length - 1,
        }),
      });
      if (!candidate) return;

      const { triangles, edges } = getMeshPositions(candidate);
      const surfaceGeometry = new BufferGeometry();
      surfaceGeometry.setAttribute(
        "position",
        new Float32BufferAttribute(triangles, 3)
      );
      const edgesGeometry = new BufferGeometry();
      edgesGeometry.setAttribute(
        "position",
        new Float32BufferAttribute(edges, 3)
      );
      surfaceObjects = [
        new Mesh(surfaceGeometry, surfaceMaterial),
        new LineSegments(edgesGeometry, edgesMaterial),
      ];
      for (const object of surfaceObjects) {
        markDecor(object);
        // Local mesh shown in the base map frame.
        object.matrixAutoUpdate = false;
        object.matrix.copy(baseMapGroup.matrixWorld);
        root.add(object);
      }
    }

    // The axis line and the clicked points. Before the first click the axis
    // follows the cursor; a free axis is a rubber band until its 2nd click.
    function updateGuide() {
      clearGuide();
      const { pivot, dirPoint } = getRevolveSession();
      const hover = hasPointer ? lastTarget?.snap?.position : null;
      const center = pivot ?? (hover ? toPlain(hover) : null);
      if (!center) return;

      const markers = [pivot, dirPoint].filter(Boolean);
      if (markers.length) {
        const geometry = new BufferGeometry();
        geometry.setAttribute(
          "position",
          new Float32BufferAttribute(
            markers.flatMap((p) => [p.x, p.y, p.z]),
            3
          )
        );
        const points = new Points(geometry, pointsMaterial);
        markDecor(points);
        guideObjects.push(points);
      }

      let ends = null;
      const dir = getAxisDirWorld();
      if (dir) {
        const half =
          (loaded?.extentM ?? 1) +
          (loaded
            ? new Vector3(center.x, center.y, center.z).distanceTo(
                loaded.baseMapGroup.localToWorld(
                  new Vector3(
                    loaded.profile[0].x,
                    loaded.profile[0].y,
                    loaded.profile[0].z
                  )
                )
              )
            : 0) +
          0.5;
        const c = new Vector3(center.x, center.y, center.z);
        ends = [
          c.clone().addScaledVector(dir, -half),
          c.clone().addScaledVector(dir, half),
        ];
      } else if (pivot && hover) {
        ends = [new Vector3(pivot.x, pivot.y, pivot.z), hover.clone()];
      }
      if (ends) {
        const line = buildConnectedPolyline(
          ends,
          makeLineMaterial({
            color: COLOR_CANDIDATE,
            linewidth: 2,
            dashed: false,
            resolution: getCanvasResolution(editor),
          })
        );
        if (line) {
          markDecor(line);
          guideObjects.push(line);
        }
      }
      for (const object of guideObjects) root.add(object);
    }

    function updateSnapCircle() {
      const circle = snapCircleRef.current;
      if (!circle) return;
      const snap = hasPointer ? lastTarget?.snap : null;
      if (!snap?.position || snap.kind === "FREE") {
        circle.style.display = "none";
        return;
      }
      const rect = lastRect ?? dom.getBoundingClientRect();
      const projected = snap.position.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) {
        circle.style.display = "none";
        return;
      }
      circle.setAttribute("cx", ((projected.x + 1) / 2) * rect.width);
      circle.setAttribute("cy", ((1 - projected.y) / 2) * rect.height);
      circle.style.stroke = COLOR_BY_KIND[snap.kind] ?? COLOR_BY_KIND.FREE;
      circle.style.display = "block";
    }

    function refresh() {
      updateCandidate();
      updateGuide();
      updateSnapCircle();
      editor.renderScene?.();
    }
    refreshRef.current = refresh;

    // The scene renders on demand: the blink drives its own frames, only
    // while a candidate is shown.
    function tick(now) {
      rafId = requestAnimationFrame(tick);
      if (!surfaceObjects.length) return;
      const phase = 0.5 + 0.5 * Math.sin((now / BLINK_PERIOD_MS) * Math.PI * 2);
      surfaceMaterial.opacity =
        SURFACE_OPACITY_MIN +
        (SURFACE_OPACITY_MAX - SURFACE_OPACITY_MIN) * phase;
      edgesMaterial.opacity = 0.4 + 0.6 * phase;
      editor.renderScene?.();
    }
    rafId = requestAnimationFrame(tick);

    async function commit() {
      if (committing) return;
      if (!candidate || !loaded) {
        dispatch(setToaster({ message: noCandidateS, severity: "warning" }));
        return;
      }
      committing = true;
      try {
        const written = await commitRevolveService({
          annotationId,
          mesh: candidate,
          metrics: loaded.metrics,
          dispatch,
        });
        if (!written) {
          dispatch(setToaster({ message: commitFailedS, severity: "error" }));
          return;
        }
        dispatch(stopRevolve());
      } catch (error) {
        console.error("[threedRevolve] commit failed", error);
        dispatch(setToaster({ message: commitFailedS, severity: "error" }));
      } finally {
        committing = false;
      }
    }

    // A click: the axis point, then the direction point of a free axis, then
    // the validation of the candidate.
    function onClick() {
      const { pivot, dirPoint } = getRevolveSession();
      const point = lastTarget?.snap?.position ?? null;
      if (!pivot) {
        if (point) setRevolvePivot(toPlain(point));
        refresh();
        return;
      }
      if (liveRef.current.axisMode === "OTHER" && !dirPoint) {
        if (
          point &&
          point.distanceTo(new Vector3(pivot.x, pivot.y, pivot.z)) >=
            MIN_AXIS_LENGTH_M
        ) {
          setRevolveDirPoint(toPlain(point));
        }
        refresh();
        return;
      }
      commit();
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
      onClick();
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A field / an open menu keeps its keys.
      if (isEditableTarget(e.target)) return;
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const live = liveRef.current;

      if (e.key === "Escape") {
        consume();
        const { pivot, dirPoint } = getRevolveSession();
        if (dirPoint) setRevolveDirPoint(null);
        else if (pivot) setRevolvePivot(null);
        else dispatch(stopRevolve());
        refresh();
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        consume();
        // The button just clicked would be activated by the keyup otherwise.
        if (document.activeElement?.tagName === "BUTTON") {
          document.activeElement.blur();
        }
        if (!e.repeat) commit();
        return;
      }
      if (live.angleMode === "OTHER") {
        if (e.key === "Backspace") {
          consume();
          freshAngleRef.current = false;
          dispatch(
            setRevolveCustomAngleText(live.customAngleText.slice(0, -1))
          );
          return;
        }
        if (ANGLE_CHAR_RE.test(e.key)) {
          consume();
          const base = freshAngleRef.current ? "" : live.customAngleText;
          freshAngleRef.current = false;
          dispatch(setRevolveCustomAngleText(base + e.key));
          return;
        }
      }
      if (e.key.length !== 1) return;
      const letter = e.key.toUpperCase();
      if (letter === "X" || letter === "Y" || letter === "Z") {
        consume();
        if (!e.repeat) dispatch(setRevolveAxisMode(letter));
        return;
      }
      if (letter === "A") {
        consume();
        if (!e.repeat) {
          dispatch(
            setRevolveAxisMode(live.axisMode === "OTHER" ? "Z" : "OTHER")
          );
        }
        return;
      }
      if (letter === "R") {
        consume();
        if (!e.repeat) dispatch(cycleRevolveAngleMode());
      }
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
      cancelAnimationFrame(rafId);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      dom.style.cursor = previousCursor;
      refreshRef.current = null;
      clearObjects(surfaceObjects);
      clearGuide();
      scene.remove(root);
      surfaceMaterial.dispose();
      edgesMaterial.dispose();
      pointsMaterial.dispose();
      resetRevolveSession();
      editor.renderScene?.();
    };
    // strings are constants; the latest values are read through liveRef
  }, [active, annotationId, findNearestSnap, dispatch]);

  // effects — the preview follows the parameters and the user frame

  useEffect(() => {
    if (active) refreshRef.current?.();
  }, [active, axisMode, angleMode, customAngleText, yawDeg]);

  // effects — entering « Autre »: the next typed digit starts a new angle

  useEffect(() => {
    freshAngleRef.current = true;
  }, [angleMode]);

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
    </svg>
  );
}
