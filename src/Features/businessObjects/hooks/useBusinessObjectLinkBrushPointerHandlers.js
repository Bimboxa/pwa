import { useEffect, useMemo, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";
import { Vector3 } from "three";

import { setToaster } from "Features/layout/layoutSlice";

import { selectMeshBrushMinFoldDeg } from "Features/meshPaint/utils/meshBrushSelectors";
import useMeshPaints from "Features/meshPaint/hooks/useMeshPaints";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import useBusinessObjectPartLinks from "./useBusinessObjectPartLinks";
import useRelsBusinessObjectAnnotation from "./useRelsBusinessObjectAnnotation";

import db from "App/db/db";
import { OwnershipError } from "App/db/ownership";
import { buildMesh3dEdgeLines } from "Features/annotationMesh3d/services/pickMesh3dEdge";
import {
  BRUSH_DRAG_PX,
  MESH_PAINT_PART_TYPES,
  PAINT_EDGE_WIDTH_PX,
  PAINT_FACE_LIFT_M,
} from "Features/meshPaint/constants/meshPaintConstants";
import {
  clearMeshBrushOverlay,
  setMeshBrushOverlay,
} from "Features/meshPaint/js/meshBrushOverlayStore";
import { createMeshBrushPicker } from "Features/meshPaint/services/meshBrushPick";
import { EDGE_SCOPE_MODES } from "Features/meshPaint/constants/edgeScopeModes";
import clipPaintGeometry from "Features/meshPaint/utils/clipPaintGeometry";
import findMeshPaintMatches from "Features/meshPaint/utils/findMeshPaintMatches";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import {
  localGeometryToPaint,
  paintGeometryToLocal,
} from "Features/meshPaint/utils/meshPaintFrame";
import {
  PAINT_REFUSAL,
  getPaintRefusalLabel,
} from "Features/meshPaint/utils/getPaintHostRefusal";
import triangulatePaintFace from "Features/meshPaint/utils/triangulatePaintFace";
import { buildStippleOverlayFromPositions } from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import getLinkBrushEdgeScopeParts from "../services/getLinkBrushEdgeScopeParts";
import toggleBusinessObjectPartLinkService from "../services/toggleBusinessObjectPartLinkService";
import toggleBusinessObjectPartLinksScopeService from "../services/toggleBusinessObjectPartLinksScopeService";
import {
  PART_LINK_MODE,
  isAnnotationFeedingBusinessObject,
  planBusinessObjectPartScope,
  planBusinessObjectPartToggle,
} from "../utils/businessObjectPartLinks";
import { selectLinkBrushPartType } from "../utils/linkToolSelectors";

// Preview of the part a click links: the object's colour (exclusion / removal:
// grey), a stipple for a face, a thick line for an edge.
const NEUTRAL_COLOR = "#9e9e9e";
const DEFAULT_COLOR = "#7b1fa2";
const FACE_PREVIEW_STYLE = {
  baseAlpha: 0.35,
  dotAlpha: 0.9,
  gridOffsetPx: 3,
  toneMapped: false,
  renderOrder: 998,
};
const PREVIEW_FACE_LIFT_M = 4 * PAINT_FACE_LIFT_M;
const PREVIEW_EDGE_WIDTH_PX = PAINT_EDGE_WIDTH_PX + 3;

// Refusals of the link brush on top of the picker's (PAINT_REFUSAL).
const LINK_REFUSAL_LABELS = {
  ALREADY_LINKED: "Annotation déjà liée en entier",
  NOT_LINKED: "Annotation non liée : rien à exclure",
  NO_HOST: "Partie sans annotation",
};

const isLive = (row) => Boolean(row) && !row.deletedAt;

function disposeObject(object) {
  if (!object) return;
  object.parent?.remove(object);
  object.traverse?.((child) => {
    child.geometry?.dispose?.();
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    materials.forEach((material) => material?.dispose?.());
  });
}

// Pointer interactions of the link brush of the business objects in the 3D
// editor ("Lien par partie", see utils/businessObjectPartLinks), active while
// selectLinkBrushPartType: an object is armed in the picking mode with the
// "Pinceau" tool. MainThreedEditor's click stands aside meanwhile.
//
// Same part picking as the « Pinceau » of the templates (meshBrushPick: the
// facet side / edge under the cursor, « Sélection de face » angle for the
// curved ones), on any annotation — a painted part designates the same part
// of its host.
// - hover (rAF): preview of the part + cursor helper (« Inclure la face »,
//   « Exclure l'arête », « Retirer », « Remplacer » or the refusal reason);
// - click (pointer up within BRUSH_DRAG_PX of the press, no Ctrl / Cmd):
//   toggleBusinessObjectPartLinkService, commits queued in click order; a
//   drag is an orbit and never links.
// Escape is the picking mode's (useBusinessObjectLinkHotkeysInThreedEditor).
export default function useBusinessObjectLinkBrushPointerHandlers() {
  const dispatch = useDispatch();

  // data

  const partType = useSelector(selectLinkBrushPartType);
  const businessObjectId = useSelector(
    (s) => s.businessObjects.linkingBusinessObjectId
  );
  const mode = useSelector((s) =>
    s.businessObjects.linkingMode === "EXCLUDE"
      ? PART_LINK_MODE.EXCLUDE
      : PART_LINK_MODE.INCLUDE
  );
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const faceSelectionAngleDeg = useSelector(
    (s) => s.threedEditor.faceSelectionAngleDeg
  );
  // Edge scope (ToggleEdgeScope, shared with the « Pinceau »): what ONE click
  // on an edge covers — the segment, the continuous edges, every edge of the
  // annotation. « Segment »: straight edges only.
  const edgeScopeMode = useSelector((s) =>
    partType === MESH_PAINT_PART_TYPES.EDGE
      ? s.mapEditor.edgeScopeMode
      : EDGE_SCOPE_MODES.SEGMENT
  );
  const smoothAngleDeg =
    partType === MESH_PAINT_PART_TYPES.EDGE &&
    edgeScopeMode === EDGE_SCOPE_MODES.SEGMENT
      ? 0
      : faceSelectionAngleDeg;
  // « Ignorer les arêtes de facettes » (shared with the « Pinceau »).
  const minFoldDeg = useSelector(selectMeshBrushMinFoldDeg);
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects.businessObjectsUpdatedAt
  );
  const { isReadOnly } = useReadOnlyScope();

  const businessObject = useLiveQuery(async () => {
    if (!businessObjectId) return null;
    const object = await db.businessObjects.get(businessObjectId);
    return isLive(object) ? object : null;
  }, [businessObjectId, businessObjectsUpdatedAt]);
  const { value: rels } = useRelsBusinessObjectAnnotation({ businessObjectId });
  // the object's own part links: what a click toggles / replaces
  const partLinks = useBusinessObjectPartLinks({ businessObjectId });
  // template paints: a painted part under the cursor designates its host part
  const { rows: paintRows } = useMeshPaints();

  const relAnnotationIdSet = useMemo(
    () => new Set((rels ?? []).map((rel) => rel.annotationId)),
    [rels]
  );
  const linkRows = useMemo(
    () => partLinks.map((part) => part.row),
    [partLinks]
  );
  const paintRowsById = useMemo(
    () => new Map(paintRows.map((row) => [row.id, row])),
    [paintRows]
  );

  // state

  // Values read by the (stable-per-activation) listeners.
  const dataRef = useRef({});
  const refreshRef = useRef(null);

  // effects

  useEffect(() => {
    dataRef.current = {
      projectId,
      scopeId,
      mode,
      businessObject,
      relAnnotationIdSet,
      linkRows,
      paintRowsById,
      isReadOnly,
      smoothAngleDeg,
      minFoldDeg,
      edgeScopeMode,
    };
  }, [
    projectId,
    scopeId,
    mode,
    businessObject,
    relAnnotationIdSet,
    linkRows,
    paintRowsById,
    isReadOnly,
    smoothAngleDeg,
    minFoldDeg,
    edgeScopeMode,
  ]);

  // Links / object / flavour changed: the helper and the preview follow (a
  // click just linked the part: « Inclure » becomes « Retirer »).
  useEffect(() => {
    refreshRef.current?.();
  }, [
    mode,
    businessObject,
    relAnnotationIdSet,
    linkRows,
    smoothAngleDeg,
    minFoldDeg,
    edgeScopeMode,
  ]);

  useEffect(() => {
    if (!partType || !businessObjectId) return undefined;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    if (!sceneManager?.scene || !dom) return undefined;

    const picker = createMeshBrushPicker(sceneManager);
    const isFace = partType === MESH_PAINT_PART_TYPES.FACE;
    let rafId = null;
    let lastEvent = null;
    let downPos = null;
    let dragging = false;
    let disposed = false;
    let queue = Promise.resolve();
    const preview = { object: null, key: null };

    dom.style.cursor = "crosshair";

    const requestRender = () => sceneManager.requestRender?.();
    const refused = (reason, label) => ({
      kind: "REFUSED",
      reason,
      label: label ?? getPaintRefusalLabel(reason),
      previewKey: `R:${reason}`,
    });

    function scheduleHover() {
      if (disposed || rafId != null || !lastEvent) return;
      rafId = requestAnimationFrame(runHover);
    }
    refreshRef.current = scheduleHover;

    function disposePreview() {
      if (preview.object) {
        disposeObject(preview.object);
        preview.object = null;
        requestRender();
      }
      preview.key = null;
    }

    // Edge scope « continuous » / « annotation »: the edges ONE click covers
    // (null: the plain click stands). Listed once per hovered edge.
    const scopeCache = { key: null, value: null, generation: 0 };
    function getScopeParts(picked, candidate) {
      const data = dataRef.current;
      if (isFace || data.edgeScopeMode === EDGE_SCOPE_MODES.SEGMENT)
        return null;
      const n =
        data.edgeScopeMode === EDGE_SCOPE_MODES.CONTINUOUS
          ? picked.hitNormal
          : null;
      const faceKey = n
        ? [n.x, n.y, n.z].map((value) => value.toFixed(2)).join(",")
        : "";
      const key = `${picked.previewKey ?? picked.paintId}|${
        data.smoothAngleDeg
      }|${data.minFoldDeg}|${data.edgeScopeMode}|${faceKey}`;
      if (scopeCache.key !== key) {
        scopeCache.key = key;
        scopeCache.generation += 1;
        scopeCache.value = getLinkBrushEdgeScopeParts({
          sceneManager,
          hostId: candidate.hostAnnotationId,
          baseMapId: candidate.baseMapId,
          clickedPart: picked.localGeometry,
          smoothAngleDeg: data.smoothAngleDeg,
          minFoldDeg: data.minFoldDeg,
          edgeScopeMode: data.edgeScopeMode,
          hitNormal: picked.hitNormal ?? null,
        });
      }
      return scopeCache.value;
    }

    // Picked part + what a click does on it.
    function resolveTarget(e) {
      const data = dataRef.current;
      const picked = picker.pick(e, {
        partType,
        armedTemplateId: null,
        smoothAngleDeg: data.smoothAngleDeg,
        minFoldDeg: data.minFoldDeg,
      });
      if (!picked) return null;
      if (picked.kind === "REFUSED") return refused(picked.reason);
      if (data.isReadOnly) return refused(PAINT_REFUSAL.READ_ONLY);
      if (!data.businessObject) return null;

      // candidate in the stored form + frame metrics of its base map
      let candidate = picked.candidate;
      let metrics = picked.metrics;
      if (picked.kind === "PAINT") {
        const row = data.paintRowsById?.get(picked.paintId);
        if (!row) return null;
        metrics = getMeshPaintMetrics(
          sceneManager.imagesManager?.baseMapsMap?.[row.baseMapId]
        );
        candidate = {
          partType: row.partType,
          hostAnnotationId: row.hostAnnotationId,
          baseMapId: row.baseMapId,
          geometry: row.geometry,
        };
      }
      if (!metrics) return refused(PAINT_REFUSAL.NO_SCALE);
      // a GLB scene facet has no host annotation: nothing to link
      if (picked.sceneHost || !candidate?.hostAnnotationId) {
        return refused("NO_HOST", LINK_REFUSAL_LABELS.NO_HOST);
      }

      const rows = (data.linkRows ?? []).filter(
        (row) => row.baseMapId === candidate.baseMapId
      );
      const matches = rows.length
        ? findMeshPaintMatches({ candidate, rows, metrics })
        : [];
      const host =
        sceneManager.annotationsManager?.getAnnotationSource?.(
          candidate.hostAnnotationId
        ) ?? null;
      const hostFeedsObject = isAnnotationFeedingBusinessObject({
        annotation: host ?? { id: candidate.hostAnnotationId },
        businessObject: data.businessObject,
        relAnnotationIdSet: data.relAnnotationIdSet,
      });
      const { action, reason } = planBusinessObjectPartToggle({
        matches,
        mode: data.mode,
        hostFeedsObject,
      });
      if (!action) return refused(reason, LINK_REFUSAL_LABELS[reason]);

      const target = {
        ...picked,
        previewKey: picked.previewKey ?? `P:${picked.paintId}`,
        candidate,
        metrics,
        action,
      };

      // edge scope: the other edges the click covers
      const scoped = getScopeParts(picked, candidate);
      if (scoped?.tooMany && action !== "REMOVED")
        return refused(PAINT_REFUSAL.TOO_MANY_PARTS);
      if (!scoped?.parts?.length) return target;
      const toItem = (item) => ({
        ...item,
        matches: rows.length
          ? findMeshPaintMatches({ candidate: item.candidate, rows, metrics })
          : [],
      });
      const others = scoped.parts
        .map((local) => {
          const geometry = localGeometryToPaint(partType, local, metrics);
          return geometry
            ? {
                local,
                candidate: {
                  partType,
                  hostAnnotationId: candidate.hostAnnotationId,
                  baseMapId: candidate.baseMapId,
                  geometry,
                  geomHash: scoped.hash,
                },
              }
            : null;
        })
        .filter(Boolean);
      // the clicked edge is one of the listed ones: it goes first, once
      const clickedTwins = new Set(
        findMeshPaintMatches({
          candidate,
          rows: others.map((item, index) => ({ ...item.candidate, id: index })),
          metrics,
        }).map((row) => row.id)
      );
      const items = [
        { local: picked.localGeometry, candidate },
        ...others.filter((item, index) => !clickedTwins.has(index)),
      ].map(toItem);
      const plan = planBusinessObjectPartScope({
        items,
        mode: data.mode,
        hostFeedsObject,
      });
      if (!plan.action) return target;
      const rowsById = new Map(rows.map((row) => [row.id, row]));
      target.scope = {
        candidates: items.map((item) => item.candidate),
        // what the preview shows: the edges written, or the links removed
        locals:
          plan.action === "REMOVED"
            ? plan.deleteIds
                .map((id) => rowsById.get(id))
                .filter(Boolean)
                .map((row) =>
                  paintGeometryToLocal(row.partType, row.geometry, metrics)
                )
                .filter(Boolean)
            : plan.add.map((item) => item.local),
        key: `S${scopeCache.generation}:${plan.add.length}:${plan.deleteIds.length}`,
      };
      return target;
    }

    function buildPreview(target, color) {
      const group = sceneManager.imagesManager?.getGroup?.(target.baseMapId);
      if (!group || !target.localGeometry) return null;
      group.updateWorldMatrix(true, false);
      const matrix = group.matrixWorld;
      const v = new Vector3();
      // only the displayed side of a part of a half-view revolution
      const shown = clipPaintGeometry(
        partType,
        target.localGeometry,
        target.clip
      );
      if (!shown && !target.scope) return null;

      if (isFace) {
        const positions = triangulatePaintFace(shown, {
          lift: PREVIEW_FACE_LIFT_M,
        }).positions;
        if (!(positions?.length >= 9)) return null;
        const world = new Float32Array(positions.length);
        for (let i = 0; i < positions.length; i += 3) {
          v.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(
            matrix
          );
          world[i] = v.x;
          world[i + 1] = v.y;
          world[i + 2] = v.z;
        }
        return buildStippleOverlayFromPositions(world, {
          ...FACE_PREVIEW_STYLE,
          color,
        });
      }

      // edge scope: every edge the click covers
      const shownEdges = target.scope
        ? target.scope.locals
            .map((local) => clipPaintGeometry(partType, local, target.clip))
            .filter(Boolean)
        : [shown];
      const positions = [];
      for (const edge of shownEdges) {
        for (const segment of edge.segments ?? []) {
          for (const p of segment) {
            v.set(p.x, p.y, p.z).applyMatrix4(matrix);
            positions.push(v.x, v.y, v.z);
          }
        }
      }
      if (positions.length < 6) return null;
      const line = buildMesh3dEdgeLines(positions, {
        color,
        linewidth: PREVIEW_EDGE_WIDTH_PX,
        domElement: dom,
      });
      const clippingManager = sceneManager.clippingManager;
      line.material.clippingPlanes =
        clippingManager?.enabled && clippingManager.planes?.length
          ? clippingManager.planes
          : null;
      return line;
    }

    function applyPreview(target) {
      const data = dataRef.current;
      const actionable = target && target.kind !== "REFUSED";
      const color = actionable
        ? target.action === "REMOVED" || data.mode === PART_LINK_MODE.EXCLUDE
          ? NEUTRAL_COLOR
          : data.businessObject?.color || DEFAULT_COLOR
        : null;
      const key = actionable
        ? `${target.previewKey}|${target.action}|${color}|${
            target.scope?.key ?? ""
          }`
        : null;
      if (key === preview.key) return;
      disposePreview();
      preview.key = key;
      if (!key) return;
      const object = buildPreview(target, color);
      if (object) {
        sceneManager.scene.add(object);
        preview.object = object;
      }
      requestRender();
    }

    function applyCursor(e, target) {
      if (!target) {
        clearMeshBrushOverlay();
        dom.style.cursor = "crosshair";
        return;
      }
      const partS = isFace ? "la face" : "l'arête";
      let label;
      let tone;
      if (target.kind === "REFUSED") {
        label = target.label;
        tone = "REFUSED";
      } else if (target.action === "REMOVED") {
        label = target.scope ? "Retirer tout" : "Retirer";
        tone = "REMOVE";
      } else {
        const isExclude = dataRef.current.mode === PART_LINK_MODE.EXCLUDE;
        label = `${isExclude ? "Exclure" : "Inclure"} ${
          target.scope ? "les arêtes" : partS
        }`;
        tone = target.action === "REPLACED" ? "REPLACE" : "PAINT";
      }
      const rect = dom.getBoundingClientRect();
      setMeshBrushOverlay({
        cursor: {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          label,
          tone,
        },
      });
      dom.style.cursor = tone === "REFUSED" ? "not-allowed" : "crosshair";
    }

    function runHover() {
      rafId = null;
      const e = lastEvent;
      if (!e || disposed) return;
      // orbit in progress: the camera moves, the helper would lie
      if (dragging) {
        clearMeshBrushOverlay();
        return;
      }
      let target = null;
      try {
        target = resolveTarget(e);
      } catch (error) {
        console.error("[businessObjectLinkBrush] pick failed", error);
      }
      applyPreview(target);
      applyCursor(e, target);
    }

    function commit(target) {
      const data = dataRef.current;
      queue = queue.then(async () => {
        try {
          const args = {
            businessObjectId,
            mode: data.mode,
            metrics: target.metrics,
            projectId: data.projectId,
            scopeId: data.scopeId,
          };
          const result = target.scope
            ? await toggleBusinessObjectPartLinksScopeService({
                ...args,
                candidates: target.scope.candidates,
              })
            : await toggleBusinessObjectPartLinkService({
                ...args,
                candidate: target.candidate,
              });
          if (!result?.action && result?.reason) {
            dispatch(
              setToaster({
                message:
                  LINK_REFUSAL_LABELS[result.reason] ??
                  "Cette partie ne peut pas être liée",
                severity: "warning",
              })
            );
          }
        } catch (error) {
          console.error("[businessObjectLinkBrush] link failed", error);
          dispatch(
            setToaster({
              message:
                error instanceof OwnershipError
                  ? error.message
                  : "Échec de la liaison de la partie",
              isError: true,
            })
          );
        }
        scheduleHover();
      });
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      dragging = false;
    }

    function onPointerMove(e) {
      lastEvent = e;
      if (downPos && !dragging) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > BRUSH_DRAG_PX || dy > BRUSH_DRAG_PX) dragging = true;
      }
      scheduleHover();
    }

    function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasPressed = Boolean(downPos);
      const wasDrag = dragging;
      downPos = null;
      dragging = false;
      lastEvent = e;
      if (!wasPressed || wasDrag || e.ctrlKey || e.metaKey) {
        scheduleHover();
        return;
      }
      let target = null;
      try {
        target = resolveTarget(e);
      } catch (error) {
        console.error("[businessObjectLinkBrush] pick failed", error);
      }
      if (!target || target.kind === "REFUSED") return;
      commit(target);
    }

    function onPointerCancel() {
      downPos = null;
      dragging = false;
    }

    function onPointerLeave() {
      lastEvent = null;
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      disposePreview();
      clearMeshBrushOverlay();
    }

    // a host rebuilt (carved, moved): refresh the part under the still cursor
    const unsubscribeReady =
      sceneManager.annotationsManager?.subscribeAnnotationReady?.(() =>
        scheduleHover()
      ) ?? null;

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    dom.addEventListener("pointerleave", onPointerLeave);

    return () => {
      disposed = true;
      refreshRef.current = null;
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      dom.removeEventListener("pointerleave", onPointerLeave);
      unsubscribeReady?.();
      if (rafId != null) cancelAnimationFrame(rafId);
      disposePreview();
      clearMeshBrushOverlay();
      dom.style.cursor = "";
    };
  }, [partType, businessObjectId, dispatch]);
}
