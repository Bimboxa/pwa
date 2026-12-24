import { useState, useRef, useCallback, useEffect } from "react";

import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { setDragCursor, clearDragCursor } from "Features/mapEditor/utils/dragCursor";
import { CURSOR_ROTATE } from "Features/mapEditorGeneric/utils/rotateCursor";

const DRAG_THRESHOLD_PX = 3;
const WRAPPER_NODE_ID = "wrapper";

/**
 * Hook qui gère le drag d'annotation entière (move, resize, rotate).
 * Inclut la logique de permission + convergence DB (optimistic updates).
 * Supports wrapper mode for group transforms on point-based annotations.
 *
 * Pattern performance : annotations et callbacks stockés dans des refs.
 */
export default function useAnnotationDrag({
  annotations,
  permissions,
  toLocalCoords,
  viewportRef,
  pendingMovesRef,
  setPendingMovesVersion,
  commitPendingRef,
  onAnnotationMoveCommit,
}) {
  // --- State ---

  const [dragAnnotationState, setDragAnnotationState] = useState(null);
  const dragAnnotationStateRef = useRef(null);

  // --- Refs pour accès synchrone ---

  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  const onAnnotationMoveCommitRef = useRef(onAnnotationMoveCommit);
  onAnnotationMoveCommitRef.current = onAnnotationMoveCommit;

  // --- Convergence DB ---
  // Détecte quand l'annotation a réellement été mise à jour dans Dexie
  // pour supprimer l'overlay optimiste (TransientAnnotationLayer)

  const commitSnapshotRef = useRef(null);
  const commitTimeoutRef = useRef(null);
  // Store multiple pending IDs for wrapper mode
  const commitPendingIdsRef = useRef(null);

  const clearCommitPending = useCallback(() => {
    // Clear single annotation pending
    if (commitPendingRef.current) {
      pendingMovesRef.current.delete(commitPendingRef.current);
      commitPendingRef.current = null;
      commitSnapshotRef.current = null;
      setPendingMovesVersion((v) => v + 1);
    }
    // Clear wrapper pending (multiple annotations)
    if (commitPendingIdsRef.current) {
      for (const id of commitPendingIdsRef.current) {
        pendingMovesRef.current.delete(id);
      }
      commitPendingIdsRef.current = null;
      commitSnapshotRef.current = null;
      setPendingMovesVersion((v) => v + 1);
    }
    if (commitTimeoutRef.current) {
      clearTimeout(commitTimeoutRef.current);
      commitTimeoutRef.current = null;
    }
  }, [commitPendingRef, pendingMovesRef, setPendingMovesVersion]);

  const startCommitPendingWatch = useCallback(() => {
    if (commitTimeoutRef.current) clearTimeout(commitTimeoutRef.current);
    commitTimeoutRef.current = setTimeout(() => {
      clearCommitPending();
    }, 500);
  }, [clearCommitPending]);

  // Détection de convergence par snapshot
  useEffect(() => {
    if (!commitPendingRef.current || !commitSnapshotRef.current) return;

    const ann = annotations?.find((a) => a.id === commitPendingRef.current);
    if (!ann) return;

    const snap = commitSnapshotRef.current;
    let hasChanged = false;

    if (ann.type === "IMAGE" && snap.partType === "TARGET") {
      hasChanged = ann.targetPoint?.x !== snap.targetX || ann.targetPoint?.y !== snap.targetY;
    } else if (
      ann.type === "IMAGE" ||
      ann.type === "RECTANGLE" ||
      ann.type === "OBJECT_3D" ||
      ann.type === "BLOCK_INSTANCE"
    ) {
      hasChanged =
        ann.bbox?.x !== snap.bboxX ||
        ann.bbox?.y !== snap.bboxY ||
        ann.bbox?.width !== snap.bboxW ||
        ann.bbox?.height !== snap.bboxH ||
        ann.rotation !== snap.rotation;
    } else if (
      (ann.type === "REVOLUTION_AXIS" || ann.type === "DISC") &&
      snap.partType?.startsWith("REVOLUTION_RIM::")
    ) {
      hasChanged =
        ann.radiusM !== snap.radiusM || ann.directionDeg !== snap.directionDeg;
    } else if (
      (ann.type === "REVOLUTION_AXIS" || ann.type === "DISC") &&
      snap.partType?.startsWith("REVOLUTION_ANGLE::")
    ) {
      hasChanged =
        ann.revolutionAngleStartDeg !== snap.angleStartDeg ||
        ann.revolutionAngleEndDeg !== snap.angleEndDeg ||
        ann.radiusM !== snap.radiusM;
    } else if (ann.type === "DETAIL" && snap.partType === "ROTATE") {
      hasChanged = ann.arrowAngle !== snap.arrowAngle;
    } else if (
      ann.type === "MARKER" ||
      ann.type === "POINT" ||
      ann.type === "DETAIL" ||
      ann.type === "DISC" ||
      ann.type === "REVOLUTION_AXIS" ||
      ann.type === "REVOLUTION_AXIS_PLACEMENT"
    ) {
      hasChanged =
        ann.point?.x !== snap.pointX || ann.point?.y !== snap.pointY;
    } else if (
      ann.type === "LABEL" ||
      ann.type === "FREE_TEXT" ||
      ann.type === "TABLE"
    ) {
      hasChanged =
        ann.targetPoint?.x !== snap.targetX ||
        ann.targetPoint?.y !== snap.targetY ||
        ann.labelPoint?.x !== snap.labelX ||
        ann.labelPoint?.y !== snap.labelY;
    } else {
      const firstPt = ann.points?.[0];
      const pointsChanged =
        firstPt?.x !== snap.firstPointX || firstPt?.y !== snap.firstPointY;
      // For rotation, also wait for the rotation metadata to be updated
      const rotationChanged = snap.rotation !== undefined
        ? ann.rotation !== snap.rotation
        : true;
      hasChanged = pointsChanged && rotationChanged;
    }

    if (hasChanged) {
      clearCommitPending();
    }
  }, [annotations, clearCommitPending, commitPendingRef]);

  // --- Initiation ---

  /**
   * Démarre un drag d'annotation (move, resize, ou rotate).
   * Retourne false si l'utilisateur n'a pas la permission.
   *
   * @param {{ nodeId: string, startMouseInLocal: {x,y}, partType: string|null, startMouseScreen: {x,y}, nodeContext?: string, wrapperAnnotationIds?: string[], wrapperBbox?: Object, rotationContext?: {center: {x,y}, startRotation: number}, anchorLocal?: {x,y}, labelElbowSeed?: {x,y} }} params
   * @returns {boolean} true si le drag a été initié
   */
  const initAnnotationDrag = useCallback(
    ({ nodeId, startMouseInLocal, partType, startMouseScreen, nodeContext, wrapperAnnotationIds, wrapperBbox, rotationContext, clickOnly, nodeOwnedDrag, anchorLocal, labelElbowSeed }) => {
      const isWrapper = nodeId === WRAPPER_NODE_ID;

      // GUARD : une empreinte est la projection d'une annotation hébergée par
      // un AUTRE fond de plan — elle n'a pas de géométrie propre à déplacer.
      if (isForeignFootprintId(nodeId)) return false;

      // GUARD : bloquer si pas propriétaire
      if (!isWrapper && !permissions.canEditAnnotation(nodeId)) return false;

      // GUARD : en mode wrapper, vérifier toutes les annotations
      if (isWrapper && wrapperAnnotationIds?.length > 0) {
        for (const annId of wrapperAnnotationIds) {
          if (!permissions.canEditAnnotation(annId)) return false;
        }
      }

      const newState = {
        active: false,
        pending: true,
        selectedAnnotationId: nodeId,
        startMouseInLocal,
        partType: partType || null,
        startMouseScreen,
        nodeContext,
        // Wrapper-specific state
        isWrapper,
        wrapperAnnotationIds: isWrapper ? wrapperAnnotationIds : null,
        wrapperBbox: isWrapper ? wrapperBbox : null,
        // Angular rotation (partType ROTATE): pivot + rotation at drag start
        rotationContext: rotationContext ?? null,
        // Click-only gesture: never activates a drag, mouseUp still selects
        // (labels are not draggable until selected).
        clickOnly: Boolean(clickOnly),
        // The node runs its own drag through pointer events (COTE / RULER
        // value labels sliding their offset): InteractionLayer only absorbs
        // the mouse gesture, and a real move must not read as a click.
        nodeOwnedDrag: Boolean(nodeOwnedDrag),
        // Reference point of the annotation at drag start (marker-like types
        // only). Snapping a whole-annotation move lands THIS on the target.
        anchorLocal: anchorLocal ?? null,
        // Label leader elbow at drag start (VARIABLE stub mode, image px):
        // carried to the commit and to the transient preview.
        labelElbowSeed: labelElbowSeed ?? null,
      };

      setDragAnnotationState(newState);
      dragAnnotationStateRef.current = newState;
      return true;
    },
    [permissions]
  );

  // --- Move ---

  /**
   * Gère le mouvement de la souris pendant un drag d'annotation.
   *
   * @param {MouseEvent} event
   * @returns {boolean} true si l'événement a été consommé
   */
  const handleAnnotationDragMove = useCallback(
    (event, snapAnchorTarget = null, constrainDelta = null) => {
      const _state = dragAnnotationStateRef.current;
      if (!_state) return false;

      // Click-only gesture: absorb the movement, never start a drag.
      if (_state.pending && _state.clickOnly) return true;

      // Threshold check
      if (_state.pending) {
        const dx = event.clientX - _state.startMouseScreen.x;
        const dy = event.clientY - _state.startMouseScreen.y;
        const dist = Math.hypot(dx, dy);

        if (dist > DRAG_THRESHOLD_PX) {
          const newState = {
            ..._state,
            pending: false,
            active: true,
          };

          setDragAnnotationState(newState);
          dragAnnotationStateRef.current = newState;

          // Revolution axis handles: force the cursor for the whole gesture
          // (the handle itself is not drawn while dragging) — rotation for
          // the cut axis ends, a crosshair for the radius / sector handles
          // so they can be positioned precisely.
          if (_state.partType?.startsWith("REVOLUTION_")) {
            setDragCursor(
              _state.partType.startsWith("REVOLUTION_RIM::ROTATE")
                ? CURSOR_ROTATE
                : "crosshair"
            );
          }

          // Optimistic overlay
          if (_state.isWrapper && _state.wrapperAnnotationIds) {
            // Set pending moves for ALL wrapped annotations
            for (const annId of _state.wrapperAnnotationIds) {
              pendingMovesRef.current.set(annId, {
                deltaPos: { x: 0, y: 0 },
                partType: _state.partType || null,
                wrapperBbox: _state.wrapperBbox,
              });
            }
          } else {
            pendingMovesRef.current.set(_state.selectedAnnotationId, {
              deltaPos: { x: 0, y: 0 },
              partType: _state.partType || null,
              labelElbowSeed: _state.labelElbowSeed ?? null,
            });
          }
          setPendingMovesVersion((v) => v + 1);
        } else {
          return true; // Absorber le mouvement
        }
      }

      // Active drag
      if (dragAnnotationStateRef.current?.active) {
        const _cur = dragAnnotationStateRef.current;
        const currentMouseInWorld = viewportRef.current?.screenToWorld(
          event.clientX,
          event.clientY
        );
        const currentMouseInLocal = toLocalCoords(currentMouseInWorld);

        let deltaPos;
        let rotationTracking = null;

        // ROTATE: angular control — deltaPos.x carries the rotation delta in
        // degrees (every downstream consumer adds it to the current rotation).
        // The cursor drives the angle around the pivot; the delta is
        // accumulated to stay continuous across the ±180° atan2 seam.
        const rotationCenter =
          _cur.partType === "ROTATE"
            ? _cur.rotationContext?.center ??
              (_cur.wrapperBbox
                ? {
                    x: _cur.wrapperBbox.x + _cur.wrapperBbox.width / 2,
                    y: _cur.wrapperBbox.y + _cur.wrapperBbox.height / 2,
                  }
                : null)
            : null;

        if (rotationCenter) {
          const pointerAngle = Math.atan2(
            currentMouseInLocal.y - rotationCenter.y,
            currentMouseInLocal.x - rotationCenter.x
          );
          const prevAngle =
            _cur.lastPointerAngle ??
            Math.atan2(
              _cur.startMouseInLocal.y - rotationCenter.y,
              _cur.startMouseInLocal.x - rotationCenter.x
            );
          let step = pointerAngle - prevAngle;
          if (step > Math.PI) step -= 2 * Math.PI;
          if (step < -Math.PI) step += 2 * Math.PI;
          const rotationAccum = (_cur.rotationAccum ?? 0) + step;

          let deltaDeg = (rotationAccum * 180) / Math.PI;

          // Shift: snap the absolute angle to 15° increments
          if (event.shiftKey) {
            const startRotation = _cur.rotationContext?.startRotation ?? 0;
            const snapped = Math.round((startRotation + deltaDeg) / 15) * 15;
            deltaDeg = snapped - startRotation;
          }

          deltaPos = { x: deltaDeg, y: 0 };
          rotationTracking = { lastPointerAngle: pointerAngle, rotationAccum };
        } else if (snapAnchorTarget && _cur.anchorLocal) {
          // Marker-like whole-move landing on a snap: the delta is measured from
          // the annotation's ANCHOR, not the cursor — otherwise the grab offset
          // would be baked in and the anchor would miss the target by however
          // far from it the user happened to click.
          deltaPos = {
            x: snapAnchorTarget.x - _cur.anchorLocal.x,
            y: snapAnchorTarget.y - _cur.anchorLocal.y,
          };
        } else {
          deltaPos = {
            x: currentMouseInLocal.x - _cur.startMouseInLocal.x,
            y: currentMouseInLocal.y - _cur.startMouseInLocal.y,
          };
          // Constrained whole-move (glued opening sliding along its host):
          // the caller maps the free delta onto the allowed one.
          if (typeof constrainDelta === "function") {
            deltaPos = constrainDelta(deltaPos) ?? deltaPos;
          }
        }

        // Update pendingMove ref (pas de re-render, lu par TransientAnnotationLayer)
        if (dragAnnotationStateRef.current.isWrapper && dragAnnotationStateRef.current.wrapperAnnotationIds) {
          // Update pending moves for ALL wrapped annotations
          for (const annId of dragAnnotationStateRef.current.wrapperAnnotationIds) {
            pendingMovesRef.current.set(annId, {
              deltaPos,
              partType: dragAnnotationStateRef.current.partType || null,
              wrapperBbox: dragAnnotationStateRef.current.wrapperBbox,
            });
          }
        } else {
          pendingMovesRef.current.set(
            dragAnnotationStateRef.current.selectedAnnotationId,
            {
              deltaPos,
              partType: dragAnnotationStateRef.current.partType || null,
              labelElbowSeed: dragAnnotationStateRef.current.labelElbowSeed ?? null,
            }
          );
        }

        const newState = {
          ...dragAnnotationStateRef.current,
          deltaPos,
          localPos: currentMouseInLocal,
          ...(rotationTracking ?? {}),
        };
        setDragAnnotationState(newState);
        dragAnnotationStateRef.current = newState;
        return true; // Action exclusive
      }

      return false;
    },
    [
      toLocalCoords,
      viewportRef,
      pendingMovesRef,
      setPendingMovesVersion,
    ]
  );

  // --- Commit ---

  /**
   * Gère la fin du drag d'annotation (mouseUp).
   *
   * @returns {boolean} true si l'événement a été traité
   */
  const handleAnnotationDragEnd = useCallback(() => {
    const _state = dragAnnotationStateRef.current;
    if (!_state) return false;

    if (_state.active) {
      const _onCommit = onAnnotationMoveCommitRef.current;
      if (_onCommit) {
        _onCommit(
          _state.selectedAnnotationId,
          _state.deltaPos,
          _state.partType,
          _state.localPos,
          { labelElbowSeed: _state.labelElbowSeed ?? null }
        );
      }

      if (_state.isWrapper && _state.wrapperAnnotationIds) {
        // Wrapper mode: track convergence on the first wrapped annotation
        const firstAnnId = _state.wrapperAnnotationIds[0];
        const ann = annotationsRef.current?.find((a) => a.id === firstAnnId);
        if (ann) {
          const snap = {
            firstPointX: ann.points?.[0]?.x,
            firstPointY: ann.points?.[0]?.y,
          };
          // For ROTATE, also track rotation to avoid detecting convergence
          // before the annotation metadata (rotation/rotationCenter) is committed.
          if (_state.partType === "ROTATE") {
            snap.rotation = ann.rotation;
          }
          commitSnapshotRef.current = snap;
        }
        commitPendingRef.current = firstAnnId;
        commitPendingIdsRef.current = [..._state.wrapperAnnotationIds];
      } else {
        // Single annotation mode
        const annId = _state.selectedAnnotationId;
        const ann = annotationsRef.current?.find((a) => a.id === annId);
        if (ann) {
          commitSnapshotRef.current = {
            bboxX: ann.bbox?.x,
            bboxY: ann.bbox?.y,
            bboxW: ann.bbox?.width,
            bboxH: ann.bbox?.height,
            rotation: ann.rotation,
            pointX: ann.point?.x,
            pointY: ann.point?.y,
            targetX: ann.targetPoint?.x,
            targetY: ann.targetPoint?.y,
            labelX: ann.labelPoint?.x,
            labelY: ann.labelPoint?.y,
            firstPointX: ann.points?.[0]?.x,
            firstPointY: ann.points?.[0]?.y,
            // Revolution axis handle drags leave `point` untouched and commit
            // scalars instead — without these the snapshot never converges and
            // the transient overlay lingers for the full fallback timeout.
            partType: _state.partType,
            radiusM: ann.radiusM,
            directionDeg: ann.directionDeg,
            angleStartDeg: ann.revolutionAngleStartDeg,
            angleEndDeg: ann.revolutionAngleEndDeg,
            // DETAIL rotation commits arrowAngle only (the point is the pivot).
            arrowAngle: ann.arrowAngle,
          };
        }
        commitPendingRef.current = annId;
      }
      startCommitPendingWatch();
    }

    // Cleanup immédiat
    setDragAnnotationState(null);
    dragAnnotationStateRef.current = null;
    document.body.style.cursor = "";
    clearDragCursor();
    return true;
  }, [commitPendingRef, startCommitPendingWatch]);

  return {
    dragAnnotationState,
    dragAnnotationStateRef,
    initAnnotationDrag,
    handleAnnotationDragMove,
    handleAnnotationDragEnd,
    clearCommitPending,
    startCommitPendingWatch,
  };
}
