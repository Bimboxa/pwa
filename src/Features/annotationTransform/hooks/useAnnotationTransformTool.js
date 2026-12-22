import { useCallback, useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import db from "App/db/db";
import { setToaster } from "Features/layout/layoutSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import useAnnotationPermissions from "Features/mapEditor/hooks/useAnnotationPermissions";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import getCarriedAnnotationIdsFromSelection from "Features/threedAnnotationMove/utils/getCarriedAnnotationIdsFromSelection";
import pickGrabbedAnnotationId from "Features/threedAnnotationMove/utils/pickGrabbedAnnotationId";

import moveRevolutionAxisCenterService from "Features/revolutionAxes/services/moveRevolutionAxisCenterService";
import moveBaseMapTraceService from "Features/baseMapTraces/services/moveBaseMapTraceService";

import commitAnnotationsTransform2d from "../services/commitAnnotationsTransform2d";
import createTransformedAnnotationCopiesService from "../services/createTransformedAnnotationCopiesService";
import {
  armMoveCopy,
  constrainMoveCursor,
  endTransformCommit,
  getTransformCopyCount,
  getTransformRotateStepDeg,
  getTransformSession,
  resetTransformSession,
  resetTransformTool,
  setMoveCopyBuffer,
  setMoveCursor,
  setRotateAngleBuffer,
  setTransformSession,
  toggleTransformRepeat,
} from "../services/transformSessionStore";
import {
  MOVE_ANNOTATION_MODE,
  ROTATE_ANNOTATION_MODE,
  isTransformToolMode,
} from "../utils/transformToolModes";
import {
  ROTATE_SHIFT_STEP_DEG,
  getOrthoConstrainedPoint,
  clampMouseAngleDeg,
  getRotatePixelAngleDeg,
  unwrapMouseAngleDeg,
} from "../utils/rotateAngle";
import {
  appendToMoveBuffer,
  appendToRotateBuffer,
  getBufferValuePart,
} from "../utils/copyBuffer";
import { isTransformable2dType } from "../utils/transform2dTypes";
import getSubSelectionPointIds from "../utils/getSubSelectionPointIds";
import { isPointBasedAnnotationType } from "Features/threedAnnotationMove/utils/annotationTransformTypes";
import {
  MULTI_COPY_POINTS_UNSUPPORTED_MESSAGE,
  MULTI_COPY_UNSUPPORTED_MESSAGE,
  ROTATE_FREE_PIVOT_NO_SELECTION_MESSAGE,
  TRANSFORM_UNSUPPORTED_GRAB_MESSAGE,
  getTransformUnsupportedTypeMessage,
} from "../constants/transformToolStrings";

// The preview stays this long at most after a commit, waiting for the
// annotations to come back from the db (TransformToolPreviewLayer clears it
// as soon as they do).
const COMMIT_PREVIEW_FALLBACK_MS = 600;
// A destination this close to the grabbed point is a no-op.
const MIN_MOVE_PX = 1e-6;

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

// ---------------------------------------------------------------------------
// useAnnotationTransformTool — 2D « Déplacer » (MOVE_ANNOTATION) and
// « Tourner » (ROTATE_ANNOTATION) drawing modes: same gesture as the 3D tools
// (threedAnnotationMove), in the base map's pixel frame.
//   Déplacer: click a point of an annotation, click the destination. While
//   carrying, digits ("1.3") constrain the distance along the cursor
//   direction and `*` + digits ("*3") turn the move into a « copie
//   multiple »: the originals stay, N - 1 copies land along the vector (copy
//   i at i × it; N is the total, original included) — "1.3*3": 3 annotations
//   in all with a 1.30 m pitch. The buffer may be
//   typed before the grab (the next grab picks it up). « Recommencer à
//   chaque clic » (R): after the click the grab survives — same anchor and
//   copies, or the moved annotations grabbed again at the destination;
//   « Copier » (C): one copy per click, repeat on.
//   Tourner: click the pivot on an annotation, click a point fixing the
//   reference axis, turn with the mouse (Shift: 15° steps) or type the angle,
//   click / Enter to validate. `*` + digits ("45*3") turn the rotation into
//   a « copie multiple »: the originals stay, N - 1 copies turned by i × the
//   angle around the pivot.
// The grabbed annotation carries the whole selection when it belongs to it
// (getCarriedAnnotationIdsFromSelection — shared with the 3D tools).
// Déplacer with a sub-selection on the single selected annotation (vertices,
// segments, an opening): only those points move, the rest of the annotation
// stays in place (getSubSelectionPointIds — never copied).
// Accepted types (isTransformable2dType): the point-based list shared with
// the 3D tools, plus COTE / RULER (db.points too) and, for a move only,
// FREE_TEXT (inline targetPoint / labelPoint, grabbed on its box).
// A revolution axis is moved alone, from its centre or one of the ends of its
// contour (not turned). The trace of a vertical base map (`isBaseMapTrace`
// pseudo POLYLINE, Features/baseMapTraces) is moved alone too: the drop
// translates the base map. The rotation pivot may be a free point of the base
// map when the annotations to turn are selected (the selection is carried).
//
// Returns the handlers InteractionLayer calls from its click / snap-marker /
// mouse-move paths; the session lives in transformSessionStore.
// ---------------------------------------------------------------------------

export default function useAnnotationTransformTool({
  annotations,
  baseMap,
  projectId,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const active = isTransformToolMode(enabledDrawingMode);

  const { canEditAnnotation } = useAnnotationPermissions({ annotations });

  // Resolved annotations (pixel points) — refs so the handlers stay stable.
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;
  const baseMapRef = useRef(baseMap);
  baseMapRef.current = baseMap;
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const enabledDrawingModeRef = useRef(enabledDrawingMode);
  enabledDrawingModeRef.current = enabledDrawingMode;

  // helpers

  // pointsOnly: the move is restricted to some points of the annotation
  // (default: read from the session).
  const toastCopiesRefused = useCallback(
    (pointsOnly = Boolean(getTransformSession().carriedPointIds)) => {
      dispatch(
        setToaster({
          message: pointsOnly
            ? MULTI_COPY_POINTS_UNSUPPORTED_MESSAGE
            : MULTI_COPY_UNSUPPORTED_MESSAGE,
          severity: "warning",
        })
      );
    },
    [dispatch]
  );

  // snap: the clicked point ({x, y} in the pixel frame) with the snapped
  // annotation's id when the click landed on one (annotationId /
  // previewAnnotationId); a ROTATE pivot may be a free point.
  const grab = useCallback(
    (kind, snap) => {
      // A selection made before arming the tool is what the tool carries:
      // the clicked point is only the reference point — it must not hand the
      // gesture over to another annotation that happens to share that point
      // (pickGrabbedAnnotationId, shared with the 3D tools).
      const selectedItems = store.getState().selection.selectedItems;
      const snapAnnotationId = snap?.annotationId ?? snap?.previewAnnotationId;
      const isCarriableType = (type) => isTransformable2dType(kind, type);
      const annotationId = pickGrabbedAnnotationId({
        snapAnnotationId,
        selectedItems,
        annotations: annotationsRef.current,
        isCarriableType,
      });
      const annotation = annotationId
        ? annotationsRef.current?.find((a) => a.id === annotationId)
        : null;
      if (!annotation || isForeignFootprintId(annotationId)) {
        dispatch(
          setToaster({
            message:
              kind === "ROTATE" && !snapAnnotationId
                ? ROTATE_FREE_PIVOT_NO_SELECTION_MESSAGE
                : TRANSFORM_UNSUPPORTED_GRAB_MESSAGE,
          })
        );
        return;
      }
      // A revolution axis can be MOVED (alone): the move re-positions it on
      // its plan (moveRevolutionAxisCenterService). It cannot be turned here
      // — its own blue handles do that.
      // Same for a DISC (centre + radius): moved alone, never turned.
      // Trace of a vertical base map: a pseudo annotation, moved alone like
      // the axis (the drop moves the base map), never turned nor copied.
      const isBaseMapTrace = Boolean(annotation.isBaseMapTrace);
      if (isBaseMapTrace && (kind !== "MOVE" || annotation.poseLocked)) {
        dispatch(
          setToaster({
            message:
              kind !== "MOVE"
                ? getTransformUnsupportedTypeMessage(kind)
                : "Position pilotée par un trait de coupe",
            severity: "warning",
          })
        );
        return;
      }
      const isRevolutionAxisMove =
        kind === "MOVE" &&
        (isBaseMapTrace ||
          annotation.type === "REVOLUTION_AXIS" ||
          annotation.type === "DISC");
      if (!isRevolutionAxisMove && !isCarriableType(annotation.type)) {
        dispatch(
          setToaster({
            message: getTransformUnsupportedTypeMessage(kind),
            severity: "warning",
          })
        );
        return;
      }

      // Sub-selection (vertices, segments, an opening) on the single selected
      // annotation: the move carries those points only. An isMesh3d / surface
      // cut annotation is always carried whole (its mesh follows ONE affine).
      const selection = store.getState().selection;
      const carriedPointIds =
        kind === "MOVE" &&
        !isRevolutionAxisMove &&
        selectedItems.length === 1 &&
        isPointBasedAnnotationType(annotation.type) &&
        !annotation.isMesh3d &&
        !annotation.surfaceCuts?.length
          ? getSubSelectionPointIds({
              annotation,
              selectedItem: selectedItems[0],
              selectedPointIds: selection.selectedPointIds,
              selectedPartIds: selection.selectedPartIds,
            })
          : null;

      const carriedAnnotationIds =
        isRevolutionAxisMove || carriedPointIds
          ? [annotationId]
          : getCarriedAnnotationIdsFromSelection({
              grabbed: {
                annotationId,
                annotationType: annotation.type,
                listingId: annotation.listingId,
                annotationTemplateId: annotation.annotationTemplateId,
                baseMapId: annotation.baseMapId,
              },
              selectedItems,
              allAnnotations: annotationsRef.current,
              dispatch,
              isCarriableType,
            });
      if (!carriedAnnotationIds.length) return;

      // Ownership / read-only: every carried annotation must be editable
      // (the check toasts on refusal).
      // (a base map trace is no stored annotation: no owner to check)
      for (const id of carriedAnnotationIds) {
        if (!isBaseMapTrace && !canEditAnnotation(id)) return;
      }

      // MOVE: the buffer typed ahead of the grab is picked up — minus its
      // `*N` tail on an annotation that is never copied (axis, disc).
      const armedBuffer =
        kind === "MOVE" ? getTransformSession().copyBuffer : "";
      const copiesRefused =
        kind === "MOVE" && (isRevolutionAxisMove || Boolean(carriedPointIds));
      const copyBuffer = copiesRefused
        ? getBufferValuePart(armedBuffer)
        : armedBuffer;
      if (copiesRefused && armedBuffer.includes("*"))
        toastCopiesRefused(Boolean(carriedPointIds));

      const anchor = { x: snap.x, y: snap.y };
      setTransformSession({
        kind,
        carriedAnnotationIds,
        carriedPointIds,
        anchor,
        reference: null,
        cursor: anchor,
        rawCursor: anchor,
        meterByPx: baseMapRef.current?.getMeterByPx?.() ?? null,
        angleDeg: 0,
        mouseAngleDeg: null,
        angleBuffer: "",
        copyBuffer,
        copiesRefused,
        committing: false,
      });
    },
    [dispatch, store, canEditAnnotation, toastCopiesRefused]
  );

  const commit = useCallback(
    async (transform) => {
      const session = getTransformSession();
      const annotationIds = session.carriedAnnotationIds;
      const currentBaseMap = baseMapRef.current;
      const imageSize =
        currentBaseMap?.getImageSize?.() || currentBaseMap?.image?.imageSize;
      // Keep the preview on the final pose until the db answers.
      setTransformSession({ committing: true });
      try {
        const single =
          transform.kind === "MOVE" && annotationIds.length === 1
            ? annotationsRef.current?.find((a) => a.id === annotationIds[0])
            : null;
        const axis = single?.type === "REVOLUTION_AXIS" ? single : null;
        const disc = single?.type === "DISC" ? single : null;
        if (single?.isBaseMapTrace) {
          await moveBaseMapTraceService({
            traceAnnotation: single,
            deltaPx: transform.deltaPx,
            host: currentBaseMap,
            dispatch,
          });
        } else if (disc) {
          // The centre is the disc's own db.points row: moved in place.
          if (!imageSize?.width || !imageSize?.height)
            throw new Error("no image size");
          const row = await db.points.get(disc.point?.id);
          if (row) {
            await db.points.update(row.id, {
              x: row.x + transform.deltaPx.x / imageSize.width,
              y: row.y + transform.deltaPx.y / imageSize.height,
            });
            dispatch(triggerAnnotationsUpdate());
          }
        } else if (axis) {
          if (!imageSize?.width || !imageSize?.height)
            throw new Error("no image size");
          await moveRevolutionAxisCenterService({
            axisId: axis.id,
            deltaNormalized: {
              x: transform.deltaPx.x / imageSize.width,
              y: transform.deltaPx.y / imageSize.height,
            },
            dispatch,
          });
        } else if (
          transform.kind === "MOVE_COPY" ||
          transform.kind === "ROTATE_COPY"
        ) {
          await createTransformedAnnotationCopiesService({
            annotations: (annotationsRef.current ?? []).filter((a) =>
              annotationIds.includes(a.id)
            ),
            transform:
              transform.kind === "MOVE_COPY"
                ? { kind: "MOVE", deltaPx: transform.deltaPx }
                : {
                    kind: "ROTATE",
                    pivotPx: transform.pivotPx,
                    angleDeg: transform.angleDeg,
                  },
            count: transform.count,
            imageSize,
            projectId: projectIdRef.current,
            activeLayerId: store.getState().layers?.activeLayerId,
            dispatch,
          });
        } else {
          await commitAnnotationsTransform2d({
            annotationIds,
            pointIds: session.carriedPointIds,
            allAnnotations: annotationsRef.current,
            transform,
            imageSize,
            meterByPx: currentBaseMap?.getMeterByPx?.(),
            projectId: projectIdRef.current,
            dispatch,
          });
        }
      } catch (err) {
        console.error("[annotationTransform] persist failed", err);
        dispatch(
          setToaster({
            message: "La transformation n'a pas pu être enregistrée",
            severity: "error",
          })
        );
        resetTransformSession();
        return;
      }
      // The preview layer ends the commit as soon as the annotations come
      // back; this covers a write that changes nothing.
      setTimeout(endTransformCommit, COMMIT_PREVIEW_FALLBACK_MS);
    },
    [dispatch, store]
  );

  const commitRotation = useCallback(() => {
    const session = getTransformSession();
    if (session.kind !== "ROTATE" || !session.reference || session.committing)
      return;
    if (Math.abs(session.angleDeg) < 1e-9) {
      resetTransformSession();
      return;
    }
    const copyCount = getTransformCopyCount(session);
    commit({
      kind: copyCount > 0 ? "ROTATE_COPY" : "ROTATE",
      pivotPx: session.anchor,
      angleDeg:
        copyCount > 0 ? getTransformRotateStepDeg(session) : session.angleDeg,
      ...(copyCount > 0 ? { count: copyCount } : {}),
    });
  }, [commit]);

  // handlers — called by InteractionLayer (positions in the pixel frame)

  const handleClick = useCallback(
    ({ mode, localPos, rawLocalPos, orthoAngleDeg, shiftKey, snap }) => {
      const session = getTransformSession();
      if (session.committing) return;
      // Move destination with Shift: ortho lock from the clicked point, the
      // snaps are ignored.
      const orthoLocked =
        shiftKey && session.kind === "MOVE" && mode === MOVE_ANNOTATION_MODE;
      const point = orthoLocked
        ? getOrthoConstrainedPoint({
            anchor: session.anchor,
            point: rawLocalPos ?? localPos,
            angleDeg: orthoAngleDeg,
          })
        : snap
          ? { x: snap.x, y: snap.y }
          : localPos;

      if (mode === MOVE_ANNOTATION_MODE) {
        if (session.kind !== "MOVE") {
          // Grab click: a point of an annotation only.
          if (!snap) return;
          grab("MOVE", snap);
          return;
        }
        // A typed distance rescales the anchor → click vector.
        const destination = constrainMoveCursor(session, point);
        const deltaPx = {
          x: destination.x - session.anchor.x,
          y: destination.y - session.anchor.y,
        };
        if (Math.hypot(deltaPx.x, deltaPx.y) < MIN_MOVE_PX) {
          resetTransformSession();
          return;
        }
        setTransformSession({ rawCursor: point, cursor: destination });
        const copyCount = getTransformCopyCount(session);
        commit(
          copyCount > 0
            ? { kind: "MOVE_COPY", deltaPx, count: copyCount }
            : { kind: "MOVE", deltaPx }
        );
        return;
      }

      if (mode === ROTATE_ANNOTATION_MODE) {
        if (session.kind !== "ROTATE") {
          // Pivot: a point of an annotation, or any point of the base map
          // when the annotations to turn are selected.
          grab("ROTATE", snap ?? { x: localPos.x, y: localPos.y });
          return;
        }
        if (!session.reference) {
          // The reference axis needs a direction.
          if (
            Math.hypot(point.x - session.anchor.x, point.y - session.anchor.y) <
            MIN_MOVE_PX
          )
            return;
          setTransformSession({
            reference: point,
            cursor: point,
            angleDeg: 0,
            mouseAngleDeg: 0,
          });
          return;
        }
        commitRotation();
      }
    },
    [grab, commit, commitRotation]
  );

  const handleMove = useCallback(
    ({ localPos, rawLocalPos, orthoAngleDeg, snap, shiftKey }) => {
      const session = getTransformSession();
      if (!session.kind || session.committing) return;
      const cursor =
        shiftKey && session.kind === "MOVE"
          ? getOrthoConstrainedPoint({
              anchor: session.anchor,
              point: rawLocalPos ?? localPos,
              angleDeg: orthoAngleDeg,
            })
          : snap
            ? { x: snap.x, y: snap.y }
            : localPos;

      if (session.kind === "ROTATE" && session.reference) {
        // A typed angle locks the pose: the mouse no longer drives it. A
        // count alone (`*4`, `/4`) does not — the copies follow the mouse.
        if (getBufferValuePart(session.angleBuffer) !== "") return;
        const rawDeg = getRotatePixelAngleDeg({
          pivot: session.anchor,
          reference: session.reference,
          cursor,
          stepDeg: shiftKey ? ROTATE_SHIFT_STEP_DEG : 0,
        });
        if (rawDeg == null) {
          setTransformSession({ cursor });
          return;
        }
        // Continuous across the half turn, held on the full turn.
        const mouseAngleDeg = unwrapMouseAngleDeg(
          rawDeg,
          session.mouseAngleDeg
        );
        setTransformSession({
          cursor,
          mouseAngleDeg,
          angleDeg: clampMouseAngleDeg(mouseAngleDeg),
        });
        return;
      }
      if (session.kind === "MOVE") {
        setMoveCursor(cursor);
        return;
      }
      setTransformSession({ cursor });
    },
    []
  );

  // effects

  // Leaving the tool (Escape, another tool, module switch) drops the session,
  // the typed-ahead buffer and « Recommencer à chaque clic » included.
  useEffect(() => {
    if (!active) return undefined;
    return () => resetTransformTool();
  }, [active, enabledDrawingMode]);

  // Keyboard — capture phase, ahead of InteractionLayer's own listener: its
  // catch-all would feed the typed digits to the segment-length buffer, and
  // its Escape exits the tool at once.
  useEffect(() => {
    if (!active) return undefined;

    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const session = getTransformSession();
      const editable = isEditableTarget(e.target);
      const rotating = session.kind === "ROTATE" && Boolean(session.reference);
      const moving = session.kind === "MOVE";
      // « Déplacer » armed, nothing grabbed: the buffer is typed ahead.
      const armedMove =
        session.kind === null &&
        enabledDrawingModeRef.current === MOVE_ANNOTATION_MODE;
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };

      if (e.key === "Escape") {
        if (session.committing) return consume();
        // Typed angle / copies → in-progress grab → (not consumed) exit the
        // tool.
        if (rotating && session.angleBuffer !== "") {
          // Back to the mouse-driven angle without copies (next mouse move
          // refreshes it).
          setTransformSession({ angleBuffer: "" });
          return consume();
        }
        if ((moving || armedMove) && session.copyBuffer !== "") {
          setMoveCopyBuffer("");
          return consume();
        }
        if (session.kind) {
          resetTransformSession();
          return consume();
        }
        return undefined;
      }

      if (e.key === "Enter") {
        if (!rotating) return undefined;
        commitRotation();
        return consume();
      }

      // The helper's angle field owns its own typing.
      if (editable) return undefined;

      // « Recommencer à chaque clic » (R) / « Copier » (C) of « Déplacer »,
      // armed or carrying.
      if ((moving || armedMove) && /^[rRcC]$/.test(e.key)) {
        if (e.repeat) return consume();
        if (e.key === "r" || e.key === "R") toggleTransformRepeat();
        else if (session.copiesRefused) toastCopiesRefused();
        else armMoveCopy();
        return consume();
      }

      if (e.key === "Backspace") {
        if (rotating && session.angleBuffer !== "")
          setRotateAngleBuffer(session.angleBuffer.slice(0, -1));
        if ((moving || armedMove) && session.copyBuffer !== "")
          setMoveCopyBuffer(session.copyBuffer.slice(0, -1));
        return consume();
      }

      // Typed distance (digits) / « copie multiple » (`*` then digits)
      // while a move is pending, or ahead of the grab. A revolution axis is
      // moved alone, never copied.
      if ((moving || armedMove) && /^[0-9.,*]$/.test(e.key)) {
        if (session.copiesRefused && e.key === "*") {
          toastCopiesRefused();
          return consume();
        }
        setMoveCopyBuffer(appendToMoveBuffer(session.copyBuffer, e.key));
        return consume();
      }

      // Typed angle (digits, a leading `-`) / « copie multiple » (`*` then
      // digits) / « répartition » (`/` then digits) while turning (3/3).
      if (/^[0-9.,;*/-]$/.test(e.key)) {
        if (rotating)
          setRotateAngleBuffer(
            appendToRotateBuffer(session.angleBuffer, e.key)
          );
        // Outside 3/3 the digits are swallowed too: these tools have no
        // segment length to constrain.
        return consume();
      }
      return undefined;
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [active, commitRotation, toastCopiesRefused]);

  return {
    onTransformToolClick: handleClick,
    onTransformToolMove: handleMove,
  };
}
