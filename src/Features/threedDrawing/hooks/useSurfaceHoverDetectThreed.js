import { useEffect, useMemo, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import {
  setSmartDetectEnabled,
  setSmartDetectMode,
  setSmartDetectionPresent,
} from "Features/mapEditor/mapEditorSlice";
import { cancelInProgressPolyline } from "Features/threedEditor/threedEditorSlice";

import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Plane,
  Raycaster,
  ShapeUtils,
  Vector2,
  Vector3,
} from "three";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useUserHiddenAnnotations from "Features/hiddenAnnotations/hooks/useUserHiddenAnnotations";
import useHandleCommitDrawing from "Features/mapEditor/hooks/useHandleCommitDrawing";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMapVectorPicker from "Features/vectorImport/hooks/useBaseMapVectorPicker";

import baseMapNormalizedToWorld from "Features/baseMaps/js/baseMapNormalizedToWorld";
import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import throttle from "Features/misc/utils/throttle";
import detectPolygonFromAnnotations from "Features/smartDetect/utils/detectPolygonFromAnnotations";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import useDrawingPreferredBaseMapId from "./useDrawingPreferredBaseMapId";
import { getLastSnap } from "../services/lastSnapStore";
import { getBaseMapWorldNormal } from "../utils/classifyFaceVsBaseMap";
import {
  buildConnectedPolyline,
  disposeObject,
  getCanvasResolution,
  makeLineMaterial,
} from "../utils/drawingOverlayLines";

// Hover detection of a closed zone (S) while a surface is drawn by clicks in
// the 3D editor — 2D parity (InteractionLayer, POLYGON_CLICK): the smallest
// loop the annotations and the imported vectors of the plan close around the
// cursor is shown in green, Space creates it.
//
// The detection is the 2D one (detectPolygonFromAnnotations), in the image
// px of the main base map: the point under the cursor is projected on its
// plane, the annotations bound the zone through their plan footprint
// whatever their height. The surface is written by the 2D commit
// (useHandleCommitDrawing): cuts, « Fusion automatique », « Eviter les
// annotations visibles » and the template height apply as in 2D.
//
// Only on the main base map (the one the 2D editor shows): off while another
// plan is selected in 3D.

const COLOR_DETECTED = 0x00ff00;
const FILL_OPACITY = 0.25;
const OUTLINE_WIDTH_PX = 3;
const DETECTION_THROTTLE_MS = 120;
// Same values as the 2D hover detection (InteractionLayer).
const DETECTION_WELD_TOLERANCE_M = 0.01;
const VECTOR_SEGMENTS_COUNT = 1500;
// Samples per arc half of the previewed contour.
const ARC_SAMPLES = 12;
// A vertex of the path in progress lies on the plan within this distance.
const ON_PLAN_EPS_M = 0.005;

function getImageSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.image?.imageSize;
}

function getMeterByPx(baseMap) {
  return typeof baseMap?.getMeterByPx === "function"
    ? baseMap.getMeterByPx()
    : baseMap?.meterByPx;
}

// World point → image px of the base map (perpendicular projection), with
// its signed distance to the plane.
function worldToImagePx(world, baseMap) {
  const size = getImageSize(baseMap);
  const rel = worldToBaseMapNormalized(world, baseMap);
  if (!rel || !size) return null;
  return { x: rel.x * size.width, y: rel.y * size.height, offset: rel.offset };
}

// Ring without its repeated closing point, arcs sampled.
function getPreviewRing(ring) {
  const n = ring.length;
  const closed =
    n > 1 &&
    Math.abs(ring[0].x - ring[n - 1].x) < 1e-6 &&
    Math.abs(ring[0].y - ring[n - 1].y) < 1e-6;
  return expandArcsInPath(
    closed ? ring.slice(0, n - 1) : ring,
    ARC_SAMPLES,
    true
  );
}

export default function useSurfaceHoverDetectThreed() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const drawingActive = useSelector((s) => s.threedEditor.drawingMode.active);
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const smartDetectEnabled = useSelector((s) => s.mapEditor.smartDetectEnabled);
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  // Surface draft, with a plain commit (an armed commit interceptor parks
  // the commit in a dialog of the 2D editor).
  const isSurfaceDraft = useSelector((s) => {
    const draft = s.annotations.newAnnotation;
    return (
      draft?.type === "POLYGON" && !draft.isOpening && !draft.commitInterceptor
    );
  });

  const mainBaseMap = useMainBaseMap();
  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  const { hiddenIdSet } = useUserHiddenAnnotations();

  // helpers

  // S toggles the detection; it runs once on.
  const toolActive =
    drawingActive && enabledDrawingMode === "POLYGON_CLICK" && isSurfaceDraft;
  const detectActive =
    toolActive &&
    smartDetectEnabled &&
    Boolean(mainBaseMap?.id) &&
    preferredBaseMapId === mainBaseMap.id;

  // What bounds a zone: the annotations the 2D editor shows on the plan.
  const loadedAnnotations = useAnnotationsV2({
    caller: "useSurfaceHoverDetectThreed",
    enabled: detectActive,
    includeBaseMapLinks: true,
    excludeListingsIds: hiddenListingsIds,
    filterByMainBaseMap: true,
    filterBySelectedScope: true,
    sortByOrderIndex: true,
    withForeignFootprints: true,
    withRevolutionFootprints: true,
  });
  const annotations = useMemo(() => {
    if (!detectActive || !loadedAnnotations) return [];
    return hiddenIdSet?.size
      ? loadedAnnotations.filter((a) => !hiddenIdSet.has(a.id))
      : loadedAnnotations;
  }, [detectActive, loadedAnnotations, hiddenIdSet]);
  const vectorPicker = useBaseMapVectorPicker(mainBaseMap, {
    enabled: detectActive,
  });
  const { handleDrawingCommit } = useHandleCommitDrawing({ annotations });

  const annotationsRef = useRef(annotations);
  const vectorPickerRef = useRef(vectorPicker);
  const mainBaseMapRef = useRef(mainBaseMap);
  const commitRef = useRef(handleDrawingCommit);
  useEffect(() => {
    annotationsRef.current = annotations;
    vectorPickerRef.current = vectorPicker;
    mainBaseMapRef.current = mainBaseMap;
    commitRef.current = handleDrawingCommit;
  });

  // Detected zone { outerRing, cuts } (image px) waiting for Space.
  const detectedRef = useRef(null);
  const committingRef = useRef(false);

  // S: detection on / off (same switch as the drawing helper card)
  useEffect(() => {
    if (!toolActive) return;
    function onKeyDown(e) {
      if (e.key !== "s" && e.key !== "S") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target;
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName) ||
        target?.isContentEditable
      )
        return;
      e.preventDefault();
      if (store.getState().mapEditor.smartDetectEnabled) {
        dispatch(setSmartDetectEnabled(false));
      } else {
        dispatch(setSmartDetectMode("HOVER"));
        dispatch(setSmartDetectEnabled(true));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toolActive, store, dispatch]);

  // detection, preview and Space commit
  useEffect(() => {
    if (!detectActive) return;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const scene = sceneManager?.scene;
    const dom = sceneManager?.renderer?.domElement;
    if (!scene || !dom) return;

    const root = new Group();
    root.name = "SurfaceHoverDetectThreed";
    scene.add(root);
    const raycaster = new Raycaster();
    let disposed = false;
    let lastPointer = null; // { clientX, clientY }

    function clearPreview() {
      if (root.children.length === 0) return;
      for (const child of [...root.children]) {
        root.remove(child);
        disposeObject(child);
      }
      sceneManager.renderScene?.();
    }

    function setDetected(result) {
      const had = Boolean(detectedRef.current);
      detectedRef.current = result ?? null;
      if (had !== Boolean(result)) {
        dispatch(setSmartDetectionPresent(Boolean(result)));
      }
    }

    // Plane the plan is displayed on: the base map plane, raised by the
    // drawing offset its image is shown at.
    function getPlanFrame(baseMap) {
      const normal = getBaseMapWorldNormal(baseMap);
      const center = baseMapNormalizedToWorld({ x: 0.5, y: 0.5 }, baseMap);
      if (!normal || !center) return null;
      const drawingOffset = store.getState().threedEditor?.drawingOffset ?? 0;
      const lift = normal.clone().multiplyScalar(drawingOffset);
      return { normal, lift, point: center.add(lift) };
    }

    // Image px under the cursor: the face of an annotation it touches,
    // projected on the plan; else where its ray meets the plan.
    function getCursorPx(baseMap, frame) {
      const snap = getLastSnap();
      if (snap?.position && snap.faceNormal && !snap.isNatural) {
        return worldToImagePx(snap.position, baseMap);
      }
      const camera = sceneManager.camera;
      if (!camera || !lastPointer) return null;
      const rect = dom.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return null;
      const ndc = new Vector2(
        ((lastPointer.clientX - rect.left) / rect.width) * 2 - 1,
        -((lastPointer.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const plane = new Plane().setFromNormalAndCoplanarPoint(
        frame.normal,
        frame.point
      );
      const hit = raycaster.ray.intersectPlane(plane, new Vector3());
      return hit ? worldToImagePx(hit, baseMap) : null;
    }

    // Vertices of the path in progress, when they all lie on the plan: they
    // close zones with the annotations, as in 2D.
    function getDrawingPointsPx(baseMap, frame) {
      const inProgress =
        store.getState().threedEditor.drawingMode.inProgressPolyline ?? [];
      const liftOffset = frame.lift.dot(frame.normal);
      const points = [];
      for (const vertex of inProgress) {
        const px = worldToImagePx(vertex, baseMap);
        if (!px || Math.abs(px.offset - liftOffset) > ON_PLAN_EPS_M) return [];
        points.push({ x: px.x, y: px.y });
      }
      return points;
    }

    function showPreview(result, baseMap, frame) {
      for (const child of [...root.children]) {
        root.remove(child);
        disposeObject(child);
      }
      const size = getImageSize(baseMap);
      const toWorld = (p) =>
        baseMapNormalizedToWorld(
          { x: p.x / size.width, y: p.y / size.height },
          baseMap
        )?.add(frame.lift);
      const rings = [result.outerRing, ...(result.cuts ?? [])]
        .filter((ring) => ring?.length >= 3)
        .map(getPreviewRing);
      const ringsWorld = rings.map((ring) => ring.map(toWorld));
      if (ringsWorld.some((ring) => ring.some((p) => !p))) return;

      // fill, cuts left open
      const [contour, ...holes] = rings.map((ring) =>
        ring.map((p) => new Vector2(p.x, p.y))
      );
      const triangles = ShapeUtils.triangulateShape(contour, holes);
      const positions = [];
      for (const p of ringsWorld.flat()) positions.push(p.x, p.y, p.z);
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        "position",
        new Float32BufferAttribute(positions, 3)
      );
      geometry.setIndex(triangles.flat());
      const fill = new Mesh(
        geometry,
        new MeshBasicMaterial({
          color: COLOR_DETECTED,
          transparent: true,
          opacity: FILL_OPACITY,
          side: DoubleSide,
          depthTest: false,
          depthWrite: false,
        })
      );
      fill.renderOrder = 998;
      root.add(fill);

      // outlines
      const resolution = getCanvasResolution(editor);
      for (const ring of ringsWorld) {
        const line = buildConnectedPolyline(
          [...ring, ring[0]],
          makeLineMaterial({
            color: COLOR_DETECTED,
            linewidth: OUTLINE_WIDTH_PX,
            resolution,
          })
        );
        if (!line) continue;
        line.renderOrder = 999;
        root.add(line);
      }
      sceneManager.renderScene?.();
    }

    const runDetection = throttle(() => {
      if (disposed || committingRef.current) return;
      const baseMap = mainBaseMapRef.current;
      const meterByPx = getMeterByPx(baseMap);
      const frame = meterByPx > 0 ? getPlanFrame(baseMap) : null;
      const mousePos = frame ? getCursorPx(baseMap, frame) : null;
      if (!mousePos) {
        setDetected(null);
        clearPreview();
        return;
      }
      const vectorLines = vectorPickerRef.current?.getDetectionAnnotations(
        mousePos,
        VECTOR_SEGMENTS_COUNT
      );
      const result = detectPolygonFromAnnotations({
        annotations: vectorLines?.length
          ? [...annotationsRef.current, ...vectorLines]
          : annotationsRef.current,
        drawingPoints: getDrawingPointsPx(baseMap, frame),
        mousePos: { x: mousePos.x, y: mousePos.y },
        tolerance: DETECTION_WELD_TOLERANCE_M / meterByPx,
        meterByPx,
      });
      if (result?.outerRing?.length >= 3) {
        setDetected(result);
        showPreview(result, baseMap, frame);
      } else {
        setDetected(null);
        clearPreview();
      }
    }, DETECTION_THROTTLE_MS);

    function onPointerMove(e) {
      // Orbit / pan drag: nothing is detected under a moving view.
      if (e.buttons !== 0) {
        lastPointer = null;
        setDetected(null);
        clearPreview();
        return;
      }
      lastPointer = { clientX: e.clientX, clientY: e.clientY };
      runDetection();
    }

    function onPointerLeave() {
      lastPointer = null;
      setDetected(null);
      clearPreview();
    }

    async function commitDetected() {
      const detected = detectedRef.current;
      if (!detected || committingRef.current) return;
      committingRef.current = true;
      setDetected(null);
      clearPreview();
      try {
        await commitRef.current(detected.outerRing, {
          closeLine: true,
          detectedCuts: detected.cuts,
        });
        // The detected zone replaces the path in progress (2D parity).
        dispatch(cancelInProgressPolyline());
      } finally {
        committingRef.current = false;
      }
    }

    // Capture phase: Space belongs to the detection while a zone is shown.
    function onKeyDown(e) {
      if (e.key !== " " && e.code !== "Space") return;
      if (!detectedRef.current) return;
      const target = e.target;
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName) ||
        target?.isContentEditable
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      // A focused button (the toolbar command just clicked) would be
      // "clicked" by the Space keyup and disarm the tool.
      if (document.activeElement?.tagName === "BUTTON") {
        document.activeElement.blur();
      }
      if (!e.repeat) commitDetected();
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      disposed = true;
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("keydown", onKeyDown, true);
      setDetected(null);
      scene.remove(root);
      disposeObject(root);
      sceneManager.renderScene?.();
    };
  }, [detectActive, store, dispatch]);
}
