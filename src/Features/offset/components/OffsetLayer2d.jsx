import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import {
  OFFSET_COLOR,
  OFFSET_MODE,
  OFFSET_PICK_PX,
} from "../constants/offsetConstants";
import commitOffsetService from "../services/commitOffsetService";
import {
  OFFSET_STAGES,
  getOffsetSession,
  editOffsetBuffer,
  patchOffsetSession,
  setOffsetStage,
  resetOffsetSession,
  setOffsetBadge,
  setOffsetClickHandler,
  subscribeOffsetSession,
} from "../services/offsetSessionStore";
import buildOffsetPlan, {
  getSignedDistanceToSegment,
} from "../utils/buildOffsetPlan";
import getOffsetPieces, {
  getOffsetScopePaths,
  pickOffsetPiece,
} from "../utils/getOffsetPieces";
import { isOffsetHost } from "../utils/isOffsetHost";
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

// « Offset » command in the 2D editor (enabledDrawingMode OFFSET). Mounted
// in the annotations group of StaticMapContent: its local frame is the pixel
// frame of the resolved annotations.
//
// - PICK: the line under the cursor is outlined in fluo green, as far as the
//   edge scope goes (segment / loop or whole line / every line of the
//   annotation — mapEditor.edgeScopeMode); a click picks it;
// - DISTANCE: the offset line follows the cursor (its distance to the picked
//   segment); typed digits lock the distance, the cursor keeps the side; a
//   click, Enter or Space commits (commitOffsetService) and the command goes
//   back to PICK; Escape goes back to PICK, then leaves (InteractionLayer).
//
// Pure overlay (no pointer events): the click comes from InteractionLayer's
// OFFSET branch through offsetSessionStore.fireOffsetClick.
export default function OffsetLayer2d({ annotations, meterByPx, imageSize }) {
  // data

  // The 3D editor has its own overlay (OffsetOverlayThreed): a 2D editor
  // still mounted behind it stays out of the session.
  const active = useSelector(
    (s) =>
      s.mapEditor.enabledDrawingMode === OFFSET_MODE &&
      !isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );

  // render

  if (!active) return null;
  return (
    <Layer
      annotations={annotations}
      meterByPx={meterByPx}
      imageSize={imageSize}
    />
  );
}

function isVisibleHost(annotation) {
  return (
    isOffsetHost(annotation) && !annotation.hidden && !annotation._layerStacked
  );
}

const toPath = ({ points, closed }) =>
  points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") +
  (closed ? " Z" : "");

const EMPTY_VIEW = { highlight: [], preview: [], isRefused: false };

function Layer({ annotations, meterByPx, imageSize }) {
  const dispatch = useDispatch();

  // data

  const scope = useSelector((s) => s.mapEditor.edgeScopeMode);
  const { isReadOnly } = useReadOnlyScope();
  const createAnnotation = useCreateAnnotation();

  // state

  const groupRef = useRef(null);
  const refreshRef = useRef(null);
  const [view, setView] = useState(EMPTY_VIEW);

  // helpers

  // in draw order: the last one is the topmost
  const hosts = useMemo(
    () => (annotations ?? []).filter(isVisibleHost),
    [annotations]
  );
  const piecesCache = useMemo(() => new WeakMap(), []);
  const dataRef = useRef(null);
  dataRef.current = {
    hosts,
    scope,
    meterByPx,
    imageSize,
    isReadOnly,
    createAnnotation,
  };

  // effects

  useEffect(() => {
    let frame = null;
    let lastEvent = null;
    let hovered = null; // {host, piece}
    let picked = null; // {hostId, piece}
    let plan = null;
    let isBusy = false;
    let lastBuffer = getOffsetSession().buffer;

    resetOffsetSession();

    const getPieces = (host) => {
      let pieces = piecesCache.get(host);
      if (!pieces) {
        pieces = getOffsetPieces(host);
        piecesCache.set(host, pieces);
      }
      return pieces;
    };

    // Cursor in the pixel frame + pick tolerance, null off the editor.
    const locate = () => {
      const group = groupRef.current;
      const svg = group?.ownerSVGElement;
      const ctm = group?.getScreenCTM?.();
      if (!lastEvent || !svg || !ctm) return null;
      const { clientX, clientY } = lastEvent;
      const rect = svg.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const point = new DOMPoint(clientX, clientY).matrixTransform(
        ctm.inverse()
      );
      const scale = Math.hypot(ctm.a, ctm.b) || 1;
      return {
        point: { x: point.x, y: point.y },
        tolerance: OFFSET_PICK_PX / scale,
        client: { x: clientX, y: clientY },
      };
    };

    const updatePick = (cursor) => {
      const data = dataRef.current;
      hovered = null;
      if (cursor) {
        let best = null;
        for (const host of data.hosts) {
          const hit = pickOffsetPiece(
            getPieces(host),
            cursor.point,
            cursor.tolerance
          );
          if (!hit) continue;
          // the nearest one, the topmost between equal distances
          if (
            !best ||
            hit.distance <= best.distance + cursor.tolerance * 1e-3
          ) {
            best = { host, piece: hit.piece, distance: hit.distance };
          }
        }
        hovered = best;
      }
      setOffsetBadge(null);
      setView(
        hovered
          ? {
              ...EMPTY_VIEW,
              highlight: getOffsetScopePaths(
                hovered.host,
                hovered.piece,
                data.scope
              ),
            }
          : EMPTY_VIEW
      );
    };

    const updateDistance = (cursor) => {
      const data = dataRef.current;
      const host = data.hosts.find((item) => item.id === picked.hostId);
      if (!host) {
        // the picked annotation is gone (deleted, hidden)
        picked = null;
        plan = null;
        patchOffsetSession({ stage: OFFSET_STAGES.PICK });
        updatePick(cursor);
        return;
      }
      const highlight = getOffsetScopePaths(host, picked.piece, data.scope);
      if (!cursor) {
        setView({ ...EMPTY_VIEW, highlight });
        return;
      }
      const { piece } = picked;
      let signed = getSignedDistanceToSegment(cursor.point, piece.a, piece.b);
      const typedM = parseOffsetDistance(getOffsetSession().buffer);
      const locked = typedM != null && data.meterByPx > 0;
      if (locked) {
        signed = (signed < 0 ? -1 : 1) * (typedM / data.meterByPx);
      }
      plan = buildOffsetPlan({
        annotation: host,
        target: {
          source: piece.source,
          cutIndex: piece.cutIndex,
          segmentIndex: piece.segmentIndex,
        },
        scope: data.scope,
        signedDistance: signed,
      });
      const isRefused = Boolean(plan.refused);
      const distanceText =
        data.meterByPx > 0
          ? formatOffsetDistance(Math.abs(signed) * data.meterByPx)
          : "";
      setOffsetBadge({
        ...cursor.client,
        text: isRefused
          ? getOffsetRefusalLabel(plan.refused)
          : [distanceText, getOffsetKindLabel(plan.kind)]
              .filter(Boolean)
              .join(" · "),
        locked: locked && !isRefused,
        tone: isRefused ? "error" : null,
      });
      setView({
        highlight,
        preview: isRefused ? [] : plan.previews,
        isRefused,
      });
    };

    const update = () => {
      frame = null;
      const cursor = locate();
      if (picked) updateDistance(cursor);
      else updatePick(cursor);
    };

    const schedule = () => {
      if (frame == null) frame = requestAnimationFrame(update);
    };

    const backToPick = () => {
      picked = null;
      plan = null;
      setOffsetStage(OFFSET_STAGES.PICK);
      schedule();
    };

    const commit = async () => {
      const data = dataRef.current;
      if (isBusy || !picked || !plan || plan.refused) return;
      if (data.isReadOnly) {
        dispatch(
          setToaster({
            message: getOffsetRefusalLabel("READ_ONLY"),
            severity: "warning",
          })
        );
        return;
      }
      const host = data.hosts.find((item) => item.id === picked.hostId);
      if (!host) return;
      isBusy = true;
      try {
        const result = await commitOffsetService({
          annotation: host,
          plan,
          imageSize: data.imageSize,
          createAnnotation: data.createAnnotation,
        });
        if (result?.refused) {
          dispatch(
            setToaster({
              message: getOffsetRefusalLabel(result.refused),
              severity: "warning",
            })
          );
        } else {
          dispatch(triggerAnnotationsUpdate());
        }
      } catch (error) {
        console.error("[offset] commit failed", error);
        dispatch(
          setToaster({ message: "Décalage impossible", severity: "error" })
        );
      } finally {
        isBusy = false;
        backToPick();
      }
    };

    const onClick = () => {
      if (picked) {
        commit();
        return;
      }
      if (!hovered) return;
      picked = { hostId: hovered.host.id, piece: hovered.piece };
      plan = null;
      setOffsetStage(OFFSET_STAGES.DISTANCE);
      schedule();
    };

    const onMove = (event) => {
      lastEvent = event;
      schedule();
    };

    const onKeyDown = (event) => {
      if (!picked) return;
      const target = event.target;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      let handled = true;
      if (event.key === "Escape") {
        backToPick();
      } else if (event.key === "Enter" || event.key === " ") {
        commit();
      } else if (event.key === "Backspace") {
        editOffsetBuffer((buffer) => buffer.slice(0, -1));
      } else if (/^[0-9.,]$/.test(event.key)) {
        editOffsetBuffer((buffer) => appendToOffsetBuffer(buffer, event.key));
      } else {
        handled = false;
      }
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    };

    // The helper field edits the buffer too: the preview follows.
    const unsubscribe = subscribeOffsetSession(() => {
      const { buffer } = getOffsetSession();
      if (buffer === lastBuffer) return;
      lastBuffer = buffer;
      schedule();
    });
    const removeClickHandler = setOffsetClickHandler(onClick);
    refreshRef.current = schedule;
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      refreshRef.current = null;
      unsubscribe();
      removeClickHandler();
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("keydown", onKeyDown, true);
      if (frame != null) cancelAnimationFrame(frame);
      resetOffsetSession();
    };
  }, [dispatch, piecesCache]);

  // The hover / preview follow a change of scope or of the annotations.
  useEffect(() => {
    refreshRef.current?.();
  }, [scope, hosts]);

  // render

  return (
    <g ref={groupRef} style={{ pointerEvents: "none" }}>
      {view.highlight.map((path, i) => (
        <path
          key={`h${i}`}
          d={toPath(path)}
          fill="none"
          stroke={OFFSET_COLOR}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {view.preview.map((path, i) => (
        <path
          key={`p${i}`}
          d={toPath(path)}
          fill="none"
          stroke={OFFSET_COLOR}
          strokeWidth={2}
          strokeDasharray="6 4"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <OffsetCursorBadge />
    </g>
  );
}
