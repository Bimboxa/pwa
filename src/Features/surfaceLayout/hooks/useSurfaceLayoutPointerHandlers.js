import { useEffect, useMemo, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import getScopeWording from "Features/scopes/utils/getScopeWording";
import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import {
  setEnabledDrawingMode,
  setSurfaceLayoutCorner,
  setSurfaceLayoutRotated,
} from "Features/mapEditor/mapEditorSlice";

import { selectLinkedListingSourceForSelectedScope } from "Features/listings/selectors/listingsSelectors";
import { selectSurfaceLayoutTemplateId } from "Features/surfaceLayout/utils/surfaceLayoutSelectors";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { OwnershipError } from "App/db/ownership";
import isEditableTarget from "Features/commandsToolbar/utils/isEditableTarget";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import {
  SURFACE_LAYOUT_DRAG_PX,
  SURFACE_LAYOUT_MAX_PLATES,
  SURFACE_LAYOUT_STRETCH_WARNING,
} from "Features/surfaceLayout/constants/surfaceLayoutConstants";
import buildSurfaceLayoutPreview from "Features/surfaceLayout/js/buildSurfaceLayoutPreview";
import createSurfaceLayoutPicker, {
  SURFACE_LAYOUT_REFUSAL,
} from "Features/surfaceLayout/js/createSurfaceLayoutPicker";
import {
  clearSurfaceLayoutOverlay,
  setSurfaceLayoutOverlay,
} from "Features/surfaceLayout/js/surfaceLayoutOverlayStore";
import commitSurfaceLayoutService from "Features/surfaceLayout/services/commitSurfaceLayoutService";
import computePlanarLayout from "Features/surfaceLayout/utils/computePlanarLayout";
import computeSurfaceLayout from "Features/surfaceLayout/utils/computeSurfaceLayout";
import getSurfaceLayoutPlateSize from "Features/surfaceLayout/utils/getSurfaceLayoutPlateSize";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

const REFUSAL_LABELS = {
  [SURFACE_LAYOUT_REFUSAL.NOT_REVOLUTION]:
    "Calepinage : surface plane ou de révolution uniquement",
  [SURFACE_LAYOUT_REFUSAL.NO_SCALE]: "Fond de plan sans échelle",
  NO_TARGET: "Fond de plan sélectionné non affiché en 3D",
  NO_SIZE: "Dimensions du rectangle manquantes dans le modèle",
  // getter: the scope wording comes from the app config, read at display time
  get READ_ONLY() {
    return `${getScopeWording().Noun} en lecture seule`;
  },
  LINKED_LISTING: "Liste liée : non modifiable",
  TOO_MANY: `Trop de plaques (plus de ${SURFACE_LAYOUT_MAX_PLATES})`,
};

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

const formatPercent = (ratio) => {
  const value = Math.round(ratio * 100);
  return `${value > 0 ? "+" : ""}${value} %`;
};

// What a click creates, for the cursor helper.
function describeLayout(layout) {
  const { count, cutCount } = layout;
  const label = `${count} plaque${count > 1 ? "s" : ""}${
    cutCount ? ` dont ${cutCount} découpée${cutCount > 1 ? "s" : ""}` : ""
  }`;
  if (layout.overlap) {
    const cm = Math.round(layout.overlapMax * 100);
    return {
      label,
      detail: cm > 0 ? `Recouvrement max ${cm} cm` : "Sans déformation",
      tone: "OK",
    };
  }
  const worst = Math.max(-layout.stretchMin, layout.stretchMax);
  if (worst < 0.005) return { label, detail: "Sans déformation", tone: "OK" };
  return {
    label,
    detail: `Déformation ${formatPercent(layout.stretchMin)} / ${formatPercent(
      layout.stretchMax
    )}`,
    tone: worst > SURFACE_LAYOUT_STRETCH_WARNING ? "WARNING" : "OK",
  };
}

// Pointer interactions of « Calepinage surface » in the 3D editor, active
// while selectIsSurfaceLayoutActive (Dessin module in 3D, RECTANGLE template
// armed with the tool). useTemplateFaceDrawBridge keeps drawingMode.active
// on meanwhile, so MainThreedEditor's selection / lasso paths stand aside;
// its hover raycast bails on the tool too.
//
// - hover (rAF): the surface of revolution under the cursor (its chained
//   profile — createSurfaceLayoutPicker), or the planar facet of any other
//   annotation → the anchor (cursor, snapped on the
//   vertices / lines of the host) → the layout (computeSurfaceLayout) → the
//   preview (anchor plate in fluo green, outline of every plate) and the
//   cursor helper (plates, cut ones, deformation / overlap);
// - click (pointer up within SURFACE_LAYOUT_DRAG_PX of the press, no Ctrl /
//   Cmd): every plate becomes an annotation mesh of the armed template
//   (commitSurfaceLayoutService, one undo step), then the tool is disarmed;
//   a drag is an orbit and never creates;
// - A: next anchor corner of the plate; R: quarter turn of the plate (Lx / Ly
//   swapped); Escape: leaves the tool (outside fields);
// - the orbit pivot follows the cursor on press (like the selection mode).
export default function useSurfaceLayoutPointerHandlers() {
  const dispatch = useDispatch();

  // data

  const templateId = useSelector(selectSurfaceLayoutTemplateId);
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const overlap = useSelector((s) => s.mapEditor.surfaceLayoutOverlap);
  const corner = useSelector((s) => s.mapEditor.surfaceLayoutCorner);
  const rotated = useSelector((s) => s.mapEditor.surfaceLayoutRotated);
  const templateProps = useSelector((s) => s.annotations.newAnnotation);
  // The plates belong to the base map selected in the editor (and its active
  // layer), whatever base map hosts the surface.
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  const linkedListingSourceByListingId = useSelector(
    selectLinkedListingSourceForSelectedScope
  );
  const { isReadOnly } = useReadOnlyScope();
  const annotationTemplates = useAnnotationTemplates();
  const createAnnotation = useCreateAnnotation();

  const armedTemplate = useMemo(
    () =>
      (annotationTemplates || []).find(
        (template) => template?.id === templateId
      ) ?? null,
    [annotationTemplates, templateId]
  );
  const plateSize = useMemo(
    () => getSurfaceLayoutPlateSize(armedTemplate ?? templateProps, rotated),
    [armedTemplate, templateProps, rotated]
  );

  const armedListingId = armedTemplate?.listingId ?? null;
  const contextRefusal = isReadOnly
    ? "READ_ONLY"
    : armedListingId &&
        Object.prototype.hasOwnProperty.call(
          linkedListingSourceByListingId || {},
          armedListingId
        )
      ? "LINKED_LISTING"
      : !plateSize
        ? "NO_SIZE"
        : null;

  // state

  // Values read by the (stable-per-activation) listeners.
  const dataRef = useRef({});
  const refreshRef = useRef(null);

  // effects

  useEffect(() => {
    dataRef.current = {
      projectId,
      armedTemplate,
      templateProps,
      plateSize,
      overlap,
      corner,
      rotated,
      contextRefusal,
      createAnnotation,
      selectedBaseMapId,
      activeLayerId,
    };
  }, [
    selectedBaseMapId,
    activeLayerId,
    projectId,
    armedTemplate,
    templateProps,
    plateSize,
    overlap,
    corner,
    rotated,
    contextRefusal,
    createAnnotation,
  ]);

  // Options changed (A / R, the helper switch): the preview follows under
  // the still cursor.
  useEffect(() => {
    refreshRef.current?.();
  }, [plateSize, overlap, corner, contextRefusal]);

  useEffect(() => {
    if (!templateId) return;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    const dom = sceneManager?.renderer?.domElement;
    if (!sceneManager?.scene || !dom) return;

    const picker = createSurfaceLayoutPicker(sceneManager);
    let rafId = null;
    let lastEvent = null;
    let downPos = null;
    let dragging = false;
    let disposed = false;
    let committing = false;
    const preview = { object: null, key: null };

    dom.style.cursor = "crosshair";

    const requestRender = () => sceneManager.requestRender?.();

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

    // Anchor under the cursor + the layout a click creates there.
    function resolveTarget(e) {
      const picked = picker.pick(e);
      if (!picked || picked.kind === "REFUSED") return picked;
      const data = dataRef.current;
      if (data.contextRefusal) {
        return { kind: "REFUSED", reason: data.contextRefusal };
      }
      const { host } = picked;
      const imagesManager = sceneManager.imagesManager;
      const targetBaseMapId = data.selectedBaseMapId ?? host.baseMapId;
      const targetGroup = imagesManager?.getGroup?.(targetBaseMapId) ?? null;
      if (!targetGroup) return { kind: "REFUSED", reason: "NO_TARGET" };
      const metrics = getMeshPaintMetrics(
        imagesManager?.baseMapsMap?.[targetBaseMapId]
      );
      if (!metrics) {
        return { kind: "REFUSED", reason: SURFACE_LAYOUT_REFUSAL.NO_SCALE };
      }
      const isPlanar = host.kind === "PLANE";
      const layout = isPlanar
        ? computePlanarLayout({
            polygons: host.polygons,
            lx: data.plateSize.lx,
            ly: data.plateSize.ly,
            anchor: picked.anchor,
            corner: data.corner,
            maxPlates: SURFACE_LAYOUT_MAX_PLATES,
          })
        : computeSurfaceLayout({
            chart: host.chart,
            lx: data.plateSize.lx,
            ly: data.plateSize.ly,
            anchor: { s: picked.s, phi: picked.phi },
            corner: data.corner,
            overlap: data.overlap,
            maxPlates: SURFACE_LAYOUT_MAX_PLATES,
          });
      if (layout?.tooMany) return { kind: "REFUSED", reason: "TOO_MANY" };
      if (!layout?.count) return null;
      return {
        ...picked,
        layout,
        metrics,
        target: {
          baseMapId: targetBaseMapId,
          group: targetGroup,
          layerId: data.activeLayerId ?? null,
        },
        previewKey: [
          host.key,
          ...(isPlanar
            ? picked.anchor.map((c) => c.toFixed(4))
            : [picked.s.toFixed(4), picked.phi.toFixed(6)]),
          data.corner,
          data.overlap ? 1 : 0,
          data.plateSize.lx,
          data.plateSize.ly,
        ].join("|"),
      };
    }

    function applyPreview(target) {
      const key = target?.kind === "HOST" ? target.previewKey : null;
      if (key === preview.key) return;
      disposePreview();
      preview.key = key;
      if (!key) return;
      const object = buildSurfaceLayoutPreview(target.host, target.layout);
      if (object) {
        sceneManager.scene.add(object);
        preview.object = object;
      }
      requestRender();
    }

    function applyCursor(target) {
      if (!target) {
        clearSurfaceLayoutOverlay();
        dom.style.cursor = "crosshair";
        return;
      }
      const rect = dom.getBoundingClientRect();
      const e = lastEvent;
      const position = {
        x: (e?.clientX ?? 0) - rect.left,
        y: (e?.clientY ?? 0) - rect.top,
      };
      if (target.kind === "REFUSED") {
        setSurfaceLayoutOverlay({
          cursor: {
            ...position,
            label: REFUSAL_LABELS[target.reason] ?? "Calepinage impossible",
            tone: "REFUSED",
          },
          anchor: null,
        });
        dom.style.cursor = "not-allowed";
        return;
      }
      setSurfaceLayoutOverlay({
        cursor: { ...position, ...describeLayout(target.layout) },
        anchor: { ...target.screen, snapped: target.snapped },
      });
      dom.style.cursor = "crosshair";
    }

    function runHover() {
      rafId = null;
      const e = lastEvent;
      if (!e || disposed) return;
      // Orbit in progress: the camera moves, the helper would lie.
      if (dragging) {
        clearSurfaceLayoutOverlay();
        return;
      }
      let target = null;
      try {
        target = resolveTarget(e);
      } catch (error) {
        console.error("[surfaceLayout] pick failed", error);
      }
      applyPreview(target);
      applyCursor(target);
    }

    async function commit(target) {
      const data = dataRef.current;
      if (committing || !data.armedTemplate) return;
      committing = true;
      dom.style.cursor = "progress";
      try {
        const result = await commitSurfaceLayoutService({
          host: target.host,
          layout: target.layout,
          template: data.armedTemplate,
          templateProps: data.templateProps,
          projectId: data.projectId,
          metrics: target.metrics,
          target: target.target,
          createAnnotationFn: data.createAnnotation,
        });
        if (!result?.count) {
          console.warn("[surfaceLayout] layout refused", result?.reason);
          dispatch(
            setToaster({ message: "Calepinage non créé", isError: true })
          );
          return;
        }
        const { count, cutCount } = result;
        dispatch(
          setToaster({
            message: `${count} plaque${count > 1 ? "s" : ""} créée${
              count > 1 ? "s" : ""
            }${cutCount ? ` (${cutCount} découpée${cutCount > 1 ? "s" : ""})` : ""}`,
          })
        );
        // One click lays the whole surface: the tool is done.
        dispatch(setEnabledDrawingMode(null));
        dispatch(setNewAnnotation({}));
      } catch (error) {
        console.error("[surfaceLayout] commit failed", error);
        dispatch(
          setToaster({
            message:
              error instanceof OwnershipError
                ? error.message
                : "Échec du calepinage",
            isError: true,
          })
        );
      } finally {
        committing = false;
        if (!disposed) {
          picker.invalidate();
          scheduleHover();
        }
      }
    }

    function onPointerDown(e) {
      // Orbit around the point under the cursor (the selection mode's
      // handlePointerDown, which stands aside while drawing).
      const controlsManager = sceneManager.controlsManager;
      if (controlsManager?.isPivotGesture?.(e)) {
        controlsManager.updateRotationPivotFromEvent?.(e);
      }
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      dragging = false;
    }

    function onPointerMove(e) {
      lastEvent = e;
      if (downPos && !dragging) {
        const dx = Math.abs(e.clientX - downPos.x);
        const dy = Math.abs(e.clientY - downPos.y);
        if (dx > SURFACE_LAYOUT_DRAG_PX || dy > SURFACE_LAYOUT_DRAG_PX) {
          dragging = true;
        }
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
        console.error("[surfaceLayout] pick failed", error);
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
      clearSurfaceLayoutOverlay();
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const key = e.key?.toLowerCase?.();
      if (e.key === "Escape") {
        dispatch(setEnabledDrawingMode(null));
        dispatch(setNewAnnotation({}));
      } else if (key === "a") {
        if (!e.repeat) {
          dispatch(setSurfaceLayoutCorner(dataRef.current.corner + 1));
        }
      } else if (key === "r") {
        if (!e.repeat) {
          dispatch(setSurfaceLayoutRotated(!dataRef.current.rotated));
        }
      } else {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    }

    // A host rebuilt (profile edited, half view flipped): hosts and snap
    // targets are read again.
    const unsubscribeReady =
      sceneManager.annotationsManager?.subscribeAnnotationReady?.(() => {
        picker.invalidate();
        scheduleHover();
      }) ?? null;

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    dom.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      disposed = true;
      refreshRef.current = null;
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      dom.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("keydown", onKeyDown, true);
      unsubscribeReady?.();
      if (rafId != null) cancelAnimationFrame(rafId);
      disposePreview();
      clearSurfaceLayoutOverlay();
      dom.style.cursor = "";
    };
  }, [templateId, dispatch]);
}
