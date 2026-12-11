import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Box3, Matrix4, Raycaster, Vector2, Vector3 } from "three";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";

import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { withUndoGroup } from "App/db/undoManager";
import { buildMesh3dEdgeLines } from "Features/annotationMesh3d/services/pickMesh3dEdge";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import isEditableTarget from "Features/commandsToolbar/utils/isEditableTarget";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import { getHostPartData } from "Features/meshPaint/js/buildHostPartIndexFromObject";
import { createMeshBrushPicker } from "Features/meshPaint/services/meshBrushPick";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import { commitDrawnPolyline } from "Features/threedDrawing/services/commitDrawnPolylineService";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import cutFaceAlongPathService from "Features/threedFaceCut/services/cutFaceAlongPathService";

import {
  OFFSET_COLOR,
  OFFSET_KINDS,
  OFFSET_MODE,
  OFFSET_SOURCES,
} from "../constants/offsetConstants";
import commitOffsetService from "../services/commitOffsetService";
import {
  OFFSET_STAGES,
  getOffsetSession,
  editOffsetBuffer,
  setOffsetStage,
  resetOffsetSession,
  setOffsetBadge,
  subscribeOffsetSession,
} from "../services/offsetSessionStore";
import buildOffsetPlan, {
  getSignedDistanceToSegment,
} from "../utils/buildOffsetPlan";
import buildOffsetWorkFrame, {
  OFFSET_FRAME_KINDS,
  buildPlanFrame,
} from "../utils/buildOffsetWorkFrame";
import getOffsetPieces, { getOffsetScopePaths } from "../utils/getOffsetPieces";
import { isOffsetLineHost, isOffsetSurfaceHost } from "../utils/isOffsetHost";
import {
  appendToOffsetBuffer,
  formatOffsetDistance,
  parseOffsetDistance,
} from "../utils/offsetBuffer";
import {
  getOffsetKindLabel,
  getOffsetRefusalLabel,
} from "../utils/offsetMessages";

import OffsetCursorBadge from "./OffsetCursorBadge";

const DRAG_THRESHOLD_PX = 4;
const HIGHLIGHT_WIDTH_PX = 5;
const PREVIEW_WIDTH_PX = 3;
// |normal.z| above which a face of a surface is parallel to its plan.
const FLAT_FACE_MIN_ALIGNMENT = 0.99;
// Above the drawing overlays of the 3D editor (10000).
const PREVIEW_RENDER_ORDER = 10001;
const HEIGHT_EPS_M = 1e-6;

const MESH_EDGE_LABEL = "Arête du maillage";
const NEW_LINE_LABEL = "Nouvelle ligne";

function disposeObject(object) {
  if (!object) return;
  object.parent?.remove(object);
  object.geometry?.dispose?.();
  object.material?.dispose?.();
}

const hasVertexHeights = (annotation) =>
  (annotation?.points ?? []).some(
    (p) => Math.abs(Number(p?.offsetBottom) || 0) > HEIGHT_EPS_M
  );

// « Offset » command in the 3D editor (enabledDrawingMode OFFSET) — same
// two steps as OffsetLayer2d: a click picks the edge under the cursor
// (outlined in fluo green as far as the edge scope goes), the offset line
// then follows the cursor in the plane of the edge (typed digits lock the
// distance) and a click / Enter / Space creates it.
//
// What the offset becomes depends on the picked edge (buildOffsetWorkFrame):
// - a line of a 2D-encoded annotation (contour / opening of a flat surface,
//   polyline): the 2D commit (commitOffsetService) — new line, inner lines
//   or new contour;
// - an edge of a 3D mesh annotation, toward the inside of its face: an edge
//   of that mesh (cutFaceAlongPathService, like the 3D pencil);
// - any other edge (wall, prism, imported object, a mesh toward the
//   outside): a standalone templateless 3D line in the plane of the face.
//
// A press that moves is an orbit, not a click. Escape goes back to the pick
// step, then leaves the mode.
export default function OffsetOverlayThreed() {
  // data

  const active = useSelector(
    (s) => s.mapEditor.enabledDrawingMode === OFFSET_MODE
  );

  // render

  if (!active) return null;
  return <Overlay />;
}

function Overlay() {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const scope = useSelector((s) => s.mapEditor.edgeScopeMode);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  const { isReadOnly } = useReadOnlyScope();
  const baseMaps = useBaseMaps()?.value;
  const createAnnotation = useCreateAnnotation();
  const updateAnnotation = useUpdateAnnotation();

  // state

  const dataRef = useRef(null);
  dataRef.current = {
    scope,
    projectId,
    scopeId,
    activeLayerId,
    isReadOnly,
    baseMaps,
    createAnnotation,
    updateAnnotation,
  };
  const refreshRef = useRef(null);

  // effects — pick, preview, pointer, keys

  useEffect(() => {
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    const camera = sceneManager?.camera;
    const scene = sceneManager?.scene;
    if (!dom || !camera || !scene) return undefined;

    resetOffsetSession();

    const picker = createMeshBrushPicker(sceneManager);
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const box = new Box3();
    const inverse = new Matrix4();
    const requestRender = () =>
      sceneManager.requestRender?.() ?? editor.renderScene?.();

    let disposed = false;
    let frameId = null;
    let lastEvent = null;
    let downPos = null;
    let isDragging = false;
    let hovered = null; // {host, frame}
    let picked = null; // {host, frame}
    let plan = null;
    let isBusy = false;
    let lastBuffer = getOffsetSession().buffer;
    const lines = { highlight: null, preview: null };

    // geometry

    // Local height of the face of a flat surface its inner lines lie in:
    // its largest face parallel to the plan (null: none).
    function getSurfaceFaceZ(host) {
      const data = getHostPartData({
        root: host.root,
        group: host.group,
        source: host.source,
        baseMap: host.baseMap,
      });
      let best = null;
      for (const island of data?.getIndex().islands ?? []) {
        if (Math.abs(island.normal?.z ?? 0) < FLAT_FACE_MIN_ALIGNMENT) continue;
        if (!best || (island.area ?? 0) > (best.area ?? 0)) best = island;
      }
      return best?.centroid?.z ?? null;
    }

    // Pickable local polylines that are no feature edge of their host: a
    // line without height, the inner lines of a flat surface.
    function getLinePaths(host, { hasSolid }) {
      const source = host.source;
      const metrics = getMeshPaintMetrics(host.baseMap);
      if (!metrics || hasVertexHeights(source)) return null;
      let z = null;
      if (hasSolid) {
        if (!isOffsetSurfaceHost(source) || !source.innerLines?.length) {
          return null;
        }
        z = getSurfaceFaceZ(host);
      } else {
        if (!isOffsetLineHost(source)) return null;
        host.group.updateWorldMatrix(true, false);
        inverse.copy(host.group.matrixWorld).invert();
        box.setFromObject(host.root);
        if (box.isEmpty()) return null;
        z = box.getCenter(new Vector3()).applyMatrix4(inverse).z;
      }
      if (z == null) return null;
      const frame = buildPlanFrame({
        annotation: source,
        piece: null,
        metrics,
        z,
      });
      return getOffsetPieces(source)
        .filter((piece) => !hasSolid || piece.source === OFFSET_SOURCES.INNER)
        .map((piece) => ({
          points: piece.path.map(frame.toLocal),
          frame: { ...frame, piece },
        }));
    }

    function pick(event) {
      const result = picker.pickEdge(event, { getLinePaths });
      if (!result) return null;
      if (result.kind === "LINE") {
        return { host: result.host, frame: result.path.frame };
      }
      const frame = buildOffsetWorkFrame({
        points: result.points,
        source: result.host.source,
        metrics: getMeshPaintMetrics(result.host.baseMap),
        index: result.index,
        hitNormal: result.hitNormal,
      });
      return frame ? { host: result.host, frame } : null;
    }

    // Frame paths → flat world positions of line segments.
    function toPositions(target, paths) {
      const matrix = target.host.group.matrixWorld;
      const positions = [];
      const v = new Vector3();
      const push = (p) => {
        const local = target.frame.toLocal(p);
        v.set(local.x, local.y, local.z).applyMatrix4(matrix);
        positions.push(v.x, v.y, v.z);
      };
      for (const { points, closed } of paths) {
        const count = closed ? points.length : points.length - 1;
        for (let i = 0; i < count; i++) {
          push(points[i]);
          push(points[(i + 1) % points.length]);
        }
      }
      return positions;
    }

    function setLine(key, target, paths, linewidth) {
      disposeObject(lines[key]);
      lines[key] = null;
      if (!target || !paths?.length) return;
      target.host.group.updateWorldMatrix(true, false);
      const positions = toPositions(target, paths);
      if (positions.length < 6) return;
      const line = buildMesh3dEdgeLines(positions, {
        color: OFFSET_COLOR,
        linewidth,
        domElement: dom,
      });
      // The live offset stays readable through the faces it lies on: no
      // depth test, and drawn with the transparent objects, after them —
      // an opaque line without depth is painted over by the translucent
      // solids and base map images rendered later.
      if (key === "preview") {
        line.material.depthTest = false;
        line.material.depthWrite = false;
        line.material.transparent = true;
        line.renderOrder = PREVIEW_RENDER_ORDER;
      }
      const clippingManager = sceneManager.clippingManager;
      line.material.clippingPlanes =
        clippingManager?.enabled && clippingManager.planes?.length
          ? clippingManager.planes
          : null;
      scene.add(line);
      lines[key] = line;
    }

    const getScopePaths = (target) =>
      getOffsetScopePaths(
        target.frame.annotation,
        target.frame.piece,
        dataRef.current.scope
      );

    // Cursor in the 2D frame of the picked edge (null: ray parallel to it).
    function getCursor2d(target) {
      const { group } = target.host;
      group.updateWorldMatrix(true, false);
      inverse.copy(group.matrixWorld).invert();
      const origin = raycaster.ray.origin.clone().applyMatrix4(inverse);
      const direction = raycaster.ray.direction
        .clone()
        .transformDirection(inverse);
      const { point, normal } = target.frame.plane;
      const denominator =
        direction.x * normal.x +
        direction.y * normal.y +
        direction.z * normal.z;
      if (Math.abs(denominator) < 1e-9) return null;
      const t =
        ((point.x - origin.x) * normal.x +
          (point.y - origin.y) * normal.y +
          (point.z - origin.z) * normal.z) /
        denominator;
      if (!(t > 0)) return null;
      return target.frame.to2d({
        x: origin.x + direction.x * t,
        y: origin.y + direction.y * t,
        z: origin.z + direction.z * t,
      });
    }

    // What a commit of `plan` on `target` writes.
    function getRoute(target, currentPlan) {
      if (target.frame.kind === OFFSET_FRAME_KINDS.PLAN) return "PLAN";
      return target.host.source?.isMesh3d &&
        currentPlan.kind === OFFSET_KINDS.INNER_LINE
        ? "MESH_EDGE"
        : "NEW_LINE";
    }

    // update

    function update() {
      frameId = null;
      if (disposed) return;
      const data = dataRef.current;
      const event = lastEvent;
      if (!picked) {
        hovered = event ? pick(event) : null;
        plan = null;
        setLine(
          "highlight",
          hovered,
          hovered ? getScopePaths(hovered) : null,
          HIGHLIGHT_WIDTH_PX
        );
        setLine("preview", null);
        setOffsetBadge(null);
        dom.style.cursor = hovered ? "pointer" : "crosshair";
        requestRender();
        return;
      }

      setLine("highlight", picked, getScopePaths(picked), HIGHLIGHT_WIDTH_PX);
      const cursor = event ? getCursor2d(picked) : null;
      if (!cursor) {
        plan = null;
        setLine("preview", null);
        setOffsetBadge(null);
        requestRender();
        return;
      }
      const { frame } = picked;
      let signed = getSignedDistanceToSegment(
        cursor,
        frame.piece.a,
        frame.piece.b
      );
      const typedM = parseOffsetDistance(getOffsetSession().buffer);
      const locked = typedM != null;
      if (locked) signed = (signed < 0 ? -1 : 1) * (typedM / frame.unit);
      plan = buildOffsetPlan({
        annotation: frame.annotation,
        target: {
          source: frame.piece.source,
          cutIndex: frame.piece.cutIndex,
          segmentIndex: frame.piece.segmentIndex,
        },
        scope: data.scope,
        signedDistance: signed,
      });
      const isRefused = Boolean(plan.refused);
      const route = isRefused ? null : getRoute(picked, plan);
      const kindLabel =
        route === "PLAN"
          ? getOffsetKindLabel(plan.kind)
          : route === "MESH_EDGE"
            ? MESH_EDGE_LABEL
            : NEW_LINE_LABEL;
      setOffsetBadge({
        x: event.clientX,
        y: event.clientY,
        text: isRefused
          ? getOffsetRefusalLabel(plan.refused)
          : `${formatOffsetDistance(Math.abs(signed) * frame.unit)} · ${kindLabel}`,
        locked: locked && !isRefused,
        tone: isRefused ? "error" : null,
      });
      setLine(
        "preview",
        picked,
        isRefused ? null : plan.previews,
        PREVIEW_WIDTH_PX
      );
      requestRender();
    }

    function schedule() {
      if (frameId == null) frameId = requestAnimationFrame(update);
    }

    function backToPick() {
      picked = null;
      plan = null;
      setOffsetStage(OFFSET_STAGES.PICK);
      schedule();
    }

    // commit

    const warn = (message, severity = "warning") =>
      dispatch(setToaster({ message, severity }));

    // World vertices of the offset lines of a plan (FACE frames).
    function getWorldPaths(target, currentPlan) {
      const matrix = target.host.group.matrixWorld;
      const paths = currentPlan.segment
        ? [
            {
              points: [currentPlan.segment.a, currentPlan.segment.b],
              closed: false,
            },
          ]
        : currentPlan.previews;
      return paths.map(({ points, closed }) => ({
        closed,
        vertices: points.map((p) => {
          const local = target.frame.toLocal(p);
          const v = new Vector3(local.x, local.y, local.z).applyMatrix4(matrix);
          return {
            x: v.x,
            y: v.y,
            z: v.z,
            baseMapId: target.host.baseMapId,
            nodeId: target.host.hostId,
          };
        }),
      }));
    }

    async function commitMeshEdge(target, currentPlan) {
      const data = dataRef.current;
      let failure = null;
      await withUndoGroup(async () => {
        for (const path of getWorldPaths(target, currentPlan)) {
          const result = await cutFaceAlongPathService({
            editor,
            vertices: path.vertices,
            closed: path.closed,
            projectId: data.projectId,
            dispatch,
            createAnnotationFn: data.createAnnotation,
            updateAnnotationFn: data.updateAnnotation,
            meshOnly: true,
          });
          if (result?.kind === "NONE" || result?.kind === "FAILED") {
            failure = result;
          }
        }
      });
      return failure ? { refused: "NO_PLAN_ENCODING" } : { kind: "MESH_EDGE" };
    }

    async function commitNewLine(target, currentPlan) {
      const data = dataRef.current;
      const draft = getTemplatelessDraft(
        "POLYLINE",
        store.getState().mapEditor.draftPropsByTemplateId?.[
          getTemplatelessDraftKey("POLYLINE")
        ]
      );
      let created = 0;
      await withUndoGroup(async () => {
        for (const path of getWorldPaths(target, currentPlan)) {
          const { annotation } = await commitDrawnPolyline({
            verticesInOrder: path.vertices.map(({ x, y, z, baseMapId }) => ({
              x,
              y,
              z,
              baseMapId,
            })),
            closeLine: path.closed,
            baseMaps: data.baseMaps || [],
            preferredBaseMapId: target.host.baseMapId,
            projectId: data.projectId,
            scopeId: data.scopeId,
            templateProps: { ...draft, type: "POLYLINE" },
            layerId: data.activeLayerId ?? null,
            createAnnotationFn: data.createAnnotation,
            ignoreTemplateHeight: true,
            reuseExistingPoints: false,
          });
          if (annotation) created += 1;
        }
      });
      return created ? { kind: "NEW_LINE" } : { refused: "NO_PLAN_ENCODING" };
    }

    async function commit() {
      const data = dataRef.current;
      if (isBusy || !picked || !plan || plan.refused) return;
      if (data.isReadOnly) {
        warn(getOffsetRefusalLabel("READ_ONLY"));
        return;
      }
      const target = picked;
      const currentPlan = plan;
      const route = getRoute(target, currentPlan);
      isBusy = true;
      try {
        target.host.group.updateWorldMatrix(true, false);
        const result =
          route === "PLAN"
            ? await commitOffsetService({
                annotation: target.frame.annotation,
                plan: currentPlan,
                imageSize: target.frame.imageSize,
                createAnnotation: data.createAnnotation,
              })
            : route === "MESH_EDGE"
              ? await commitMeshEdge(target, currentPlan)
              : await commitNewLine(target, currentPlan);
        if (result?.refused) warn(getOffsetRefusalLabel(result.refused));
        else dispatch(triggerAnnotationsUpdate());
      } catch (error) {
        console.error("[offset] 3D commit failed", error);
        warn("Décalage impossible", "error");
      } finally {
        isBusy = false;
        if (!disposed) backToPick();
      }
    }

    // pointer

    function onClick() {
      if (picked) {
        commit();
        return;
      }
      if (!hovered) return;
      picked = hovered;
      plan = null;
      setOffsetStage(OFFSET_STAGES.DISTANCE);
      schedule();
    }

    function onPointerMove(e) {
      if (downPos) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
      }
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      lastEvent = { clientX: e.clientX, clientY: e.clientY };
      schedule();
    }

    function onPointerLeave() {
      lastEvent = null;
      schedule();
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
      if (!hadDown || wasDrag || e.ctrlKey || e.metaKey) return;
      onClick();
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (e.key === "Escape") {
        consume();
        if (picked) backToPick();
        else dispatch(setEnabledDrawingMode(null));
        return;
      }
      if (!picked) return;
      if (e.key === " " || e.key === "Enter") {
        consume();
        if (document.activeElement?.tagName === "BUTTON") {
          document.activeElement.blur();
        }
        if (!e.repeat) commit();
      } else if (e.key === "Backspace") {
        consume();
        editOffsetBuffer((buffer) => buffer.slice(0, -1));
      } else if (/^[0-9.,]$/.test(e.key)) {
        consume();
        editOffsetBuffer((buffer) => appendToOffsetBuffer(buffer, e.key));
      }
    }

    // The helper field edits the buffer too: the preview follows.
    const unsubscribe = subscribeOffsetSession(() => {
      const { buffer } = getOffsetSession();
      if (buffer === lastBuffer) return;
      lastBuffer = buffer;
      schedule();
    });
    refreshRef.current = schedule;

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
      refreshRef.current = null;
      unsubscribe();
      if (frameId != null) cancelAnimationFrame(frameId);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      dom.style.cursor = previousCursor;
      disposeObject(lines.highlight);
      disposeObject(lines.preview);
      resetOffsetSession();
      requestRender();
    };
  }, [dispatch, store]);

  // The outline / preview follow a change of edge scope.
  useEffect(() => {
    refreshRef.current?.();
  }, [scope]);

  // render

  return <OffsetCursorBadge />;
}
