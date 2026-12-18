import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import {
  setRotateAnnotationModeActive,
  setRotateAnnotationCarriedIds,
  setRotateAnnotationReferenceSet,
  bumpSnapIndexEpoch,
} from "Features/threedEditor/threedEditorSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import { buildIndex } from "Features/threedDrawing/hooks/useVertexSnap";
import useAnnotationPermissions from "Features/mapEditor/hooks/useAnnotationPermissions";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import commitCutLineTransformService from "Features/threedCutLines/services/commitCutLineTransformService";
import createCutLineCopiesService from "Features/threedCutLines/services/createCutLineCopiesService";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import createTransformedAnnotationCopiesService from "Features/annotationTransform/services/createTransformedAnnotationCopiesService";
import { appendToRotateBuffer } from "Features/annotationTransform/utils/copyBuffer";
import {
  ROTATE_AXIS_OFF_PLAN_REFUSED_MESSAGE,
  ROTATE_FREE_PIVOT_NO_SELECTION_MESSAGE,
} from "Features/annotationTransform/constants/transformToolStrings";

import resolveAnnotationFromSnap from "../utils/resolveAnnotationFromSnap";
import getCarriedAnnotationIdsFromSelection from "../utils/getCarriedAnnotationIdsFromSelection";
import pickGrabbedAnnotationId from "../utils/pickGrabbedAnnotationId";
import { isTransformable3dType } from "../utils/annotationTransformTypes";
import getCarriedAnnotationRoot, {
  restoreCarriedRootPoses,
} from "../utils/getCarriedAnnotationRoot";
import {
  ROTATE_AXIS_NORMAL,
  ROTATE_AXIS_Z,
  getRotateBearingFrame,
  setRotateGrabAxis,
} from "../utils/rotateAxisFrame";
import commitAnnotationsTransformFrom3d from "../services/commitAnnotationsTransformFrom3d";
import commitAnnotationsAxisRotationFrom3d from "../services/commitAnnotationsAxisRotationFrom3d";
import setRotateAxisDirectionService from "../services/setRotateAxisDirectionService";
import setRotateAngleBufferService from "../services/setRotateAngleBufferService";
import {
  disposeCopyGhosts,
  getGrabCopyCount,
  getGrabRotateStepPhi,
  holdCopyGhostsUntilBuilt,
  poseCopyGhostsRotated,
} from "../services/moveCopyGhostsThreed";
import {
  getLastRotateAnnotationSnap,
  getRotateAnnotationGrab,
  setRotateAnnotationGrab,
  clearRotateAnnotationGrab,
} from "../services/rotateAnnotationSessionStore";

// Mirrors useRotateBaseMapPointerHandlers.
const DRAG_THRESHOLD_PX = 4;

// Characters accepted by the typed `<angle>[*<copies>]` buffer (degrees;
// appendToRotateBuffer validates the grammar).
const ANGLE_BUFFER_CHAR_RE = /^[0-9.,*/-]$/;

// Same guard as the 2D hotkeys: never steal keystrokes from a real field.
const isEditableTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
};

// Restores the rotating annotation roots to their pivot-click poses
// (Escape / mode exit) and drops the copy ghosts.
function restoreRotatedAnnotations() {
  const grab = getRotateAnnotationGrab();
  if (!grab) return;
  const editor = getActiveThreedEditor();
  disposeCopyGhosts(grab);
  restoreCarriedRootPoses(editor, grab);
  editor?.renderScene?.();
  clearRotateAnnotationGrab();
}

// Wires click + key handlers for the "Tourner" (rotate annotation) mode of
// the Dessin (MAP) module's 3D editor — CAD-style 3 clicks, mirroring
// useRotateBaseMapPointerHandlers but on the selected point-based
// annotations of one base map: the 1st click sets the pivot — on an
// annotation vertex (implicit-selection rule, like the move tool) or, when
// the annotations to turn are selected, anywhere (edge, base map plane,
// free point: the selection is carried, the clicked point is the pivot);
// the 2nd click
// fixes the reference axis; the mouse then rotates the carried annotations
// around the rotation axis through the pivot; the 3rd click (or Enter)
// commits. Esc cancels the in-progress rotation, or exits the mode when
// nothing is grabbed.
// Rotation axis (« Direction de l'axe », `D` toggles —
// rotateAnnotationMode.axisDirection, utils/rotateAxisFrame): the vertical
// (default) or the normal of the base map. About the normal — or the
// vertical of a horizontal base map, the same axis — the commit writes the
// new 2D point coordinates; about the vertical of a vertical / sloped base
// map the annotations leave their plan and are frozen into meshes
// (commitAnnotationsAxisRotationFrom3d).
// Maillage (MESHES) module: the tool turns a cut line, and only that
// (Features/threedCutLines) — one line at a time, rebuilt on the scene at
// the commit (commitCutLineTransformService), its copies written by
// createCutLineCopiesService.
// Typed buffer in the rotation phase (`<angle>[*<copies>]`): digits lock
// the angle; `*` + digits ("*3") keep the originals in place and preview N
// copies turned by i × the angle (moveCopyGhostsThreed), the commit writes
// the copies (createTransformedAnnotationCopiesService).
// (Re)builds the target-only snap index of the in-progress rotation: every
// carried annotation root is excluded (same rationale as the move tool), so
// their live pose never enters the index and the rebuild is safe
// mid-rotation. Called on discrete events only (pivot click, reference
// click, snap index epoch) — never on pointer move. An index frozen at the
// pivot click missed every object hidden at that time and shown again before
// the last click.
function refreshRotateAnnotationGrabTargets(editor, grab) {
  const roots = grab.annotationIds
    .map((id) => getCarriedAnnotationRoot(editor, id))
    .filter(Boolean);
  const { verts, adjacency } = buildIndex(editor?.sceneManager?.scene, {
    excludeSubtrees: roots,
  });
  grab.targetVerts = verts;
  grab.targetAdjacency = adjacency;
}

export default function useRotateAnnotationPointerHandlers({ annotations }) {
  const dispatch = useDispatch();
  const store = useStore();

  const active = useSelector((s) => s.threedEditor.rotateAnnotationMode.active);

  const { canEditAnnotation } = useAnnotationPermissions({ annotations });

  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  // Base map rows — the host of a turned cut line (its rebuild).
  const baseMaps = useBaseMaps()?.value;
  const baseMapsRef = useRef(baseMaps);
  baseMapsRef.current = baseMaps;

  // Dessin (MAP) and Maillage (MESHES) modules only: force-deactivate on
  // module switch (the pointer effect's cleanup restores the carried poses).
  const moduleKey = useSelector((s) => s.viewers.selectedViewerKey);
  useEffect(() => {
    if (active && moduleKey !== "MAP" && moduleKey !== "MESHES") {
      dispatch(setRotateAnnotationModeActive(false));
    }
  }, [active, moduleKey, dispatch]);

  // The scene's objects changed mid-rotation (an object shown / hidden, a
  // reload): resync the target-only index of the in-progress rotation.
  const snapIndexEpoch = useSelector(
    (s) => s.threedEditor.drawingMode.snapIndexEpoch
  );
  useEffect(() => {
    const grab = getRotateAnnotationGrab();
    if (active && grab) {
      refreshRotateAnnotationGrabTargets(getActiveThreedEditor(), grab);
    }
  }, [active, snapIndexEpoch]);

  useEffect(() => {
    if (!active) return;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    if (!dom) return;

    let downPos = null;
    let isDragging = false;

    function onPointerDown(e) {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
    }

    function onPointerMove(e) {
      if (!downPos) return;
      const dx = Math.abs(e.clientX - downPos.x);
      const dy = Math.abs(e.clientY - downPos.y);
      if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) isDragging = true;
    }

    // The annotation a pivot click grabs (pickGrabbedAnnotationId): a
    // selection made before arming the tool is what turns — the clicked
    // vertex is only the pivot, even when it is shared with an unselected
    // annotation (whose mesh the snap resolves to); a free pivot turns the
    // first carriable annotation of the selection. Without a carriable
    // selection, the owner of the snapped vertex (the whole selection then
    // follows through the implicit-selection rule).
    // Returns { grabbed, group } or null (toasted).
    const isMeshesModule = () =>
      store.getState().viewers.selectedViewerKey === "MESHES";

    // Types the 3D rotate carries: point tracings and imported 3D objects —
    // in the Maillage module, a cut line only.
    const isCarriableType = (type) =>
      isMeshesModule()
        ? type === "CUT_LINE"
        : isTransformable3dType("ROTATE", type);

    const getBaseMapRow = (baseMapId) =>
      (baseMapsRef.current || []).find((b) => b.id === baseMapId) ?? null;

    function toastCutLineRefused() {
      dispatch(
        setToaster({
          message:
            "Ligne de coupe non modifiée : un point sort du fond de plan",
          severity: "warning",
        })
      );
    }

    function resolveGrabbedAtPivot(snap) {
      const resolved =
        snap.kind === "VERTEX" ? resolveAnnotationFromSnap(editor, snap) : null;
      const grabbedId = pickGrabbedAnnotationId({
        snapAnnotationId: resolved?.annotationId ?? null,
        selectedItems: store.getState().selection.selectedItems,
        annotations: annotationsRef.current,
        isCarriableType,
      });

      if (!grabbedId) {
        dispatch(
          setToaster({
            message: resolved
              ? "Sélectionnez un point d'une annotation"
              : ROTATE_FREE_PIVOT_NO_SELECTION_MESSAGE,
          })
        );
        return null;
      }

      if (grabbedId === resolved?.annotationId) {
        if (
          isForeignFootprintId(resolved.annotationId) ||
          !resolved.group ||
          !resolved.baseMapId
        ) {
          dispatch(
            setToaster({ message: "Sélectionnez un point d'une annotation" })
          );
          return null;
        }
        if (!isCarriableType(resolved.annotationType)) {
          dispatch(
            setToaster({
              message: isMeshesModule()
                ? "Dans le module Maillage, seule une ligne de coupe peut être tournée"
                : "Ce type d'annotation ne peut pas être tourné ici",
              severity: "warning",
            })
          );
          return null;
        }
        return { grabbed: resolved, group: resolved.group };
      }

      // Selected (carriable by construction) annotation: its own base map
      // group frames the pivot.
      const first = annotationsRef.current?.find((a) => a.id === grabbedId);
      const group = first
        ? editor?.sceneManager?.imagesManager?.getGroup(first.baseMapId)
        : null;
      if (!first || !group) {
        dispatch(
          setToaster({ message: ROTATE_FREE_PIVOT_NO_SELECTION_MESSAGE })
        );
        return null;
      }
      return {
        grabbed: {
          annotationId: first.id,
          annotationType: first.type,
          listingId: first.listingId,
          annotationTemplateId: first.annotationTemplateId,
          baseMapId: first.baseMapId,
        },
        group,
      };
    }

    function grabPivotAtSnap(snap) {
      const picked = resolveGrabbedAtPivot(snap);
      if (!picked) return;
      const { grabbed: resolved, group } = picked;

      let annotationIds = getCarriedAnnotationIdsFromSelection({
        grabbed: resolved,
        selectedItems: store.getState().selection.selectedItems,
        allAnnotations: annotationsRef.current,
        dispatch,
        isCarriableType,
      });
      if (!annotationIds.length) return;
      // A cut line (Maillage module) is turned alone, with its own commit
      // (commitCutLineTransformService).
      const isCutLine = resolved.annotationType === "CUT_LINE";
      if (isCutLine) annotationIds = [resolved.annotationId];

      for (const id of annotationIds) {
        if (!canEditAnnotation(id)) return;
      }

      const roots = [];
      const rootStartPoses = new Map();
      const carriedIds = [];
      for (const id of annotationIds) {
        const root = getCarriedAnnotationRoot(editor, id);
        if (!root) {
          console.warn("[threedAnnotationMove] no 3D object for", id);
          continue;
        }
        roots.push(root);
        rootStartPoses.set(id, {
          position: root.position.clone(),
          rotZ: root.rotation.z,
          quaternion: root.quaternion.clone(),
          scale: root.scale.clone(),
        });
        carriedIds.push(id);
      }
      if (!carriedIds.length) return;

      group.updateWorldMatrix(true, false);
      const pivotLocal = group.worldToLocal(snap.position.clone());

      const grab = {
        baseMapId: resolved.baseMapId,
        annotationIds: carriedIds,
        isCutLine,
        pivot: snap.position.clone(),
        pivotLocal: { x: pivotLocal.x, y: pivotLocal.y, z: pivotLocal.z },
        rootStartPoses,
        refPoint: null,
        refBearing: null,
        currentPhi: 0,
        angleBuffer: "",
        ghosts: [],
        // Resolved snapshot of the carried annotations (copy ghosts).
        carriedAnnotations: (annotationsRef.current ?? []).filter((a) =>
          carriedIds.includes(a.id)
        ),
        targetVerts: [],
        targetAdjacency: new Map(),
      };
      // Rotation axis → bearing frame (grab.axisFrame / bearingPivot).
      const { rotateAnnotationMode, axesSettings } =
        store.getState().threedEditor;
      const turnable = setRotateGrabAxis(grab, {
        group,
        axisDirection: rotateAnnotationMode.axisDirection,
        yawDeg: axesSettings.yawDeg,
      });
      if (!turnable) {
        dispatch(
          setToaster({
            message: ROTATE_AXIS_OFF_PLAN_REFUSED_MESSAGE,
            severity: "warning",
          })
        );
        return;
      }
      // Fresh target-only snap index (carried roots excluded).
      refreshRotateAnnotationGrabTargets(editor, grab);
      setRotateAnnotationGrab(grab);
      dispatch(setRotateAnnotationCarriedIds(carriedIds));
    }

    // 2nd click: fix the reference axis (pivot → clicked point), measured in
    // the XY plane of the bearing frame (the base map's LOCAL frame, or the
    // horizontal frame of a rotation about the vertical). A click on the
    // pivot itself — or right on the rotation axis — is degenerate: ignored.
    function fixReferenceAxis(grab, target) {
      const frame = getRotateBearingFrame(editor, grab);
      if (!frame) return;
      const local = frame.worldToLocal(target.position.clone());
      const dx = local.x - grab.bearingPivot.x;
      const dy = local.y - grab.bearingPivot.y;
      if (Math.hypot(dx, dy) < 0.005) return;
      grab.refPoint = target.position.clone();
      grab.refBearing = Math.atan2(dy, dx);
      grab.currentPhi = 0;
      grab.mousePhiDeg = 0;
      // The rotation phase starts: resync the targets with what is visible
      // now (the carried roots are still at their start pose).
      refreshRotateAnnotationGrabTargets(editor, grab);
      dispatch(setRotateAnnotationReferenceSet(true));
    }

    // « Copie multiple »: the originals never moved; the ghosts stand for
    // the copies until the AnnotationsManager has built them. The pixel
    // transform mirrors commitAnnotationsTransformFrom3d (local y up → pixel
    // y down: pivot Y flipped, angle negated).
    async function commitRotatedCopies(grab) {
      const phi = grab.currentPhi;
      const count = getGrabCopyCount(grab);
      const imagesManager = editor?.sceneManager?.imagesManager;
      const metrics = getBaseMapForRender(
        imagesManager?.baseMapsMap?.[grab.baseMapId]
      );
      if (!phi || !metrics) {
        disposeCopyGhosts(grab);
        clearRotateAnnotationGrab();
        dispatch(setRotateAnnotationCarriedIds([]));
        return;
      }
      poseCopyGhostsRotated(grab, phi);
      // Copy i is written at i × the step: `phi` itself (`*N`) or its share
      // of the total sweep (`/N`). Read before the grab is cleared.
      const stepPhi = getGrabRotateStepPhi(grab, phi);
      const ghostsHolder = { ghosts: grab.ghosts };
      grab.ghosts = [];
      clearRotateAnnotationGrab();
      dispatch(setRotateAnnotationCarriedIds([]));

      const { meterByPx, imageWidth, imageHeight } = metrics;
      let newAnnotationIds = [];
      try {
        if (grab.isCutLine) {
          // Each copy is a new cut line, extended on the scene on its own.
          const result = await createCutLineCopiesService({
            editor,
            annotationId: grab.annotationIds[0],
            baseMap: getBaseMapRow(grab.baseMapId),
            transform: { kind: "ROTATE", pivot: grab.pivotLocal, phi: stepPhi },
            count,
            dispatch,
          });
          newAnnotationIds = result.newAnnotationIds;
          if (result.skippedCount > 0) toastCutLineRefused();
        } else {
          const result = await createTransformedAnnotationCopiesService({
            annotations: (annotationsRef.current ?? []).filter((a) =>
              grab.annotationIds.includes(a.id)
            ),
            transform: {
              kind: "ROTATE",
              pivotPx: {
                x: imageWidth / 2 + grab.pivotLocal.x / meterByPx,
                y: imageHeight / 2 - grab.pivotLocal.y / meterByPx,
              },
              angleDeg: (-stepPhi * 180) / Math.PI,
            },
            count,
            imageSize: { width: imageWidth, height: imageHeight },
            projectId: store.getState().projects.selectedProjectId,
            activeLayerId: store.getState().layers?.activeLayerId,
            dispatch,
          });
          newAnnotationIds = result?.newAnnotationIds ?? [];
        }
      } catch (err) {
        console.error(
          "[threedAnnotationMove] rotated copies persist failed",
          err
        );
      }
      holdCopyGhostsUntilBuilt(editor, ghostsHolder, newAnnotationIds, null, {
        cutLines: Boolean(grab.isCutLine),
      });
      if (newAnnotationIds.length) dispatch(bumpSnapIndexEpoch());
    }

    // Rotation about the vertical off the base map normal: the annotations
    // (or their copies) are written as meshes.
    async function commitAxisRotation(grab) {
      const phi = grab.currentPhi;
      const count = getGrabCopyCount(grab);
      if (count > 0) poseCopyGhostsRotated(grab, phi);
      const stepPhi = count > 0 ? getGrabRotateStepPhi(grab, phi) : phi;
      const ghostsHolder = { ghosts: grab.ghosts };
      grab.ghosts = [];
      clearRotateAnnotationGrab();
      dispatch(setRotateAnnotationCarriedIds([]));
      if (!phi) {
        disposeCopyGhosts(ghostsHolder);
        editor?.renderScene?.();
        return;
      }
      let result = { newAnnotationIds: [], refusedIds: grab.annotationIds };
      try {
        result = await commitAnnotationsAxisRotationFrom3d({
          editor,
          grab,
          phi: stepPhi,
          count,
          activeLayerId: store.getState().layers?.activeLayerId,
          dispatch,
        });
      } catch (err) {
        console.error(
          "[threedAnnotationMove] axis rotation persist failed",
          err
        );
      }
      holdCopyGhostsUntilBuilt(editor, ghostsHolder, result.newAnnotationIds);
      if (result.refusedIds.length) {
        // Not written: back where they were.
        restoreCarriedRootPoses(editor, {
          annotationIds: result.refusedIds,
          rootStartPoses: grab.rootStartPoses,
        });
        editor?.renderScene?.();
        dispatch(
          setToaster({
            message: ROTATE_AXIS_OFF_PLAN_REFUSED_MESSAGE,
            severity: "warning",
          })
        );
      }
    }

    async function commitRotation(grab) {
      if (grab.axisFrame) {
        await commitAxisRotation(grab);
        return;
      }
      if (getGrabCopyCount(grab) > 0) {
        await commitRotatedCopies(grab);
        return;
      }
      const phi = grab.currentPhi;
      // The overlay already posed the roots — the poses stay applied, the
      // post-commit rebuild swaps the carried objects with fresh geometry.
      clearRotateAnnotationGrab();
      dispatch(setRotateAnnotationCarriedIds([]));
      if (!phi) return;
      try {
        if (grab.isCutLine) {
          const written = await commitCutLineTransformService({
            editor,
            annotationId: grab.annotationIds[0],
            baseMap: getBaseMapRow(grab.baseMapId),
            transform: { kind: "ROTATE", pivot: grab.pivotLocal, phi },
            dispatch,
          });
          if (!written) {
            // Refused commit: the line goes back where it was.
            restoreCarriedRootPoses(editor, grab);
            editor?.renderScene?.();
            toastCutLineRefused();
          }
          return;
        }
        await commitAnnotationsTransformFrom3d({
          editor,
          annotationIds: grab.annotationIds,
          baseMapId: grab.baseMapId,
          transform: {
            kind: "ROTATE",
            pivotLocal: grab.pivotLocal,
            phi,
          },
          allAnnotations: annotationsRef.current,
          projectId: store.getState().projects.selectedProjectId,
          dispatch,
        });
      } catch (err) {
        console.error("[threedAnnotationMove] rotate persist failed", err);
        if (grab.isCutLine) {
          restoreCarriedRootPoses(editor, grab);
          editor?.renderScene?.();
        }
      }
    }

    async function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDragging;
      downPos = null;
      isDragging = false;
      if (wasDrag) return;

      const grab = getRotateAnnotationGrab();
      if (!grab) {
        // Pivot click: an annotation vertex, or any point with a selection.
        const snap = getLastRotateAnnotationSnap();
        if (!snap?.position) return;
        grabPivotAtSnap(snap);
      } else if (grab.refBearing == null) {
        // Reference-axis click: snapped or free point.
        const target = getLastRotateAnnotationSnap();
        if (!target?.position) return;
        fixReferenceAxis(grab, target);
      } else {
        await commitRotation(grab);
      }
    }

    function onPointerCancel() {
      downPos = null;
      isDragging = false;
    }

    // Typed buffer → slice, ghosts, immediate pose (the overlay redraws its
    // helpers on the next pointer move).
    function setAngleBuffer(grab, buffer) {
      setRotateAngleBufferService({ editor, buffer, dispatch });
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const grab = getRotateAnnotationGrab();

      if (e.key === "Escape") {
        if (grab?.angleBuffer) {
          // Drop the typed angle / copies first (back to the mouse-driven
          // angle).
          setAngleBuffer(grab, "");
        } else if (grab) {
          // Cancel the in-progress rotation: put the annotations back.
          restoreRotatedAnnotations();
          dispatch(setRotateAnnotationCarriedIds([]));
        } else {
          dispatch(setRotateAnnotationModeActive(false));
        }
        return;
      }

      // « Direction de l'axe » (D), armed or carrying: the vertical ↔ the
      // base map normal. The « Crayon » command yields the key meanwhile.
      // Not in the Maillage module: a cut line always turns about the
      // normal of its base map.
      if ((e.key === "d" || e.key === "D") && !isMeshesModule()) {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        const { rotateAnnotationMode, axesSettings } =
          store.getState().threedEditor;
        setRotateAxisDirectionService({
          editor,
          axisDirection:
            rotateAnnotationMode.axisDirection === ROTATE_AXIS_Z
              ? ROTATE_AXIS_NORMAL
              : ROTATE_AXIS_Z,
          yawDeg: axesSettings.yawDeg,
          dispatch,
        });
        return;
      }

      // Typed angle buffer — rotation phase only, and never steal keystrokes
      // from a real field (the toolbar field feeds the same buffer through
      // onChangeText).
      if (!grab || grab.refBearing == null) return;

      if (e.key === "Enter") {
        commitRotation(grab);
        return;
      }

      if (isEditableTarget(e.target)) return;

      if (e.key === "Backspace" || e.key === "Delete") {
        if (!grab.angleBuffer) return;
        e.preventDefault();
        e.stopPropagation();
        setAngleBuffer(grab, grab.angleBuffer.slice(0, -1));
        return;
      }
      if (ANGLE_BUFFER_CHAR_RE.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const next = appendToRotateBuffer(grab.angleBuffer, e.key);
        if (next !== grab.angleBuffer) setAngleBuffer(grab, next);
      }
    }

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    // Capture phase: the typed digits / Backspace must reach the buffer
    // before the window-scoped shortcuts of the other features (same as the
    // extrude value buffer).
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
      // Leaving the mode mid-rotation: put the annotations back.
      restoreRotatedAnnotations();
    };
  }, [active, dispatch, store, canEditAnnotation]);
}
