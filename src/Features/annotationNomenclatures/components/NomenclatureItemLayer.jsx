import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { useDispatch, useSelector } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { selectActiveNomenclatureId } from "../annotationNomenclaturesSlice";

import NodeNomenclatureItemStatic from "./NodeNomenclatureItemStatic";

import {
  AXIS_SNAP_COLOR,
  AXIS_SNAP_SCREEN_PX,
  NOMENCLATURE_ITEM_MODE,
  TARGET_HOVER_COLOR,
} from "../constants/nomenclatureConstants";
import addNomenclatureItemService, {
  ADD_NOMENCLATURE_ITEM_ERROR,
} from "../services/addNomenclatureItemService";
import { getNomenclatureAxisSnap } from "../utils/nomenclatureItemGeometry";
import {
  getNomenclatureGuide,
  registerNomenclatureItemHandlers,
  setNomenclatureGuide,
  subscribeNomenclatureGuide,
} from "../utils/nomenclatureItemStore";
import {
  getNomenclatureKey,
  isNomenclatureItem,
  isNomenclatureTable,
  isNomenclatureTarget,
} from "../utils/nomenclaturePredicates";
import { resolveNomenclatureRow } from "../utils/nomenclatureTable";

const ERROR_LABELS = {
  [ADD_NOMENCLATURE_ITEM_ERROR.NO_NOMENCLATURE]:
    "La nomenclature n'existe plus : créez-en une ou sélectionnez-en une autre",
  [ADD_NOMENCLATURE_ITEM_ERROR.NO_TARGET]:
    "Cette annotation ne peut pas recevoir d'item",
  [ADD_NOMENCLATURE_ITEM_ERROR.TABLE_FULL]:
    "Le tableau de la nomenclature est plein",
};

// Glow of the annotation the next item will point at: set on its DOM node
// (whatever its geometry — arcs, bands, holes), removed when the hover ends.
// Constant on screen: the blur follows the zoom published by the viewport.
const HOVER_FILTER = [3, 8]
  .map(
    (px) =>
      `drop-shadow(0 0 calc(${px}px / var(--map-zoom, 1)) ${TARGET_HOVER_COLOR})`
  )
  .join(" ");

// Far enough to cross any base map (image px).
const GUIDE_REACH = 1e6;

// Overlay of the nomenclature items in the 2D editor, mounted in the
// annotations group of StaticMapContent (its local frame is the pixel frame
// of the resolved annotations).
//
// 1. « Ajouter un item » armed (mapEditor.enabledDrawingMode ===
//    NOMENCLATURE_ITEM), two clicks:
//    - the annotation under the cursor glows; the 1st click picks it (the
//      pointed spot, and through it the annotation template of the row);
//    - the disc then follows the cursor, its axes snapping on the discs
//      already placed (Shift bypasses); the 2nd click places it.
//    The mode stays armed for the next item; Escape cancels the pending 1st
//    click, then leaves the mode. The clicks and Escape come from
//    InteractionLayer through nomenclatureItemStore.
// 2. The crosshair of a disc being placed or dragged (the drag constraint
//    of InteractionLayer publishes it), its snapped axes highlighted.
//
// Pure overlay: no pointer event.
export default function NomenclatureItemLayer({ annotations, containerK }) {
  const dispatch = useDispatch();

  // data

  const armed = useSelector(
    (s) => s.mapEditor.enabledDrawingMode === NOMENCLATURE_ITEM_MODE
  );
  const activeNomenclatureId = useSelector(selectActiveNomenclatureId);
  const guide = useSyncExternalStore(
    subscribeNomenclatureGuide,
    getNomenclatureGuide
  );

  // state

  const groupRef = useRef(null);
  // 1st click done: { annotationId, target } (image px)
  const [pending, setPending] = useState(null);
  const pendingRef = useRef(null);
  pendingRef.current = pending;
  // disc centre following the cursor (image px), after the 1st click
  const [ghostCenter, setGhostCenter] = useState(null);
  const ghostCenterRef = useRef(null);
  // annotation under the cursor, before the 1st click
  const hoverRef = useRef(null);
  const glowRef = useRef(null);

  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  // helpers

  const nomenclature = useMemo(
    () =>
      armed
        ? ((annotations ?? []).find(
            (a) => a.id === activeNomenclatureId && isNomenclatureTable(a)
          ) ?? null)
        : null,
    [armed, annotations, activeNomenclatureId]
  );
  const nomenclatureRef = useRef(nomenclature);
  nomenclatureRef.current = nomenclature;

  // number the pending item will carry (existing row of its template, else
  // the next one)
  const ghostNumber = useMemo(() => {
    if (!pending || !nomenclature) return "";
    const target = (annotations ?? []).find(
      (a) => a.id === pending.annotationId
    );
    if (!target) return "";
    return (
      resolveNomenclatureRow({
        table: nomenclature.table,
        nomenclature: nomenclature.nomenclature,
        key: getNomenclatureKey(target),
      })?.number ?? ""
    );
  }, [pending, nomenclature, annotations]);

  // effects — « Ajouter un item » armed

  useEffect(() => {
    if (!armed) return undefined;

    let frame = null;
    let lastEvent = null;

    const setGlow = (element) => {
      if (glowRef.current === element) return;
      if (glowRef.current) glowRef.current.style.filter = "";
      glowRef.current = element;
      if (element) element.style.filter = HOVER_FILTER;
    };

    const setGhost = (center) => {
      ghostCenterRef.current = center;
      setGhostCenter(center);
    };

    const reset = () => {
      hoverRef.current = null;
      setGlow(null);
      setPending(null);
      pendingRef.current = null;
      setGhost(null);
      setNomenclatureGuide(null);
    };

    // cursor in the local frame + image px per screen px
    const readCursor = (event) => {
      const group = groupRef.current;
      const ctm = group?.getScreenCTM?.();
      if (!ctm) return null;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        ctm.inverse()
      );
      return {
        point: { x: point.x, y: point.y },
        scale: Math.hypot(ctm.a, ctm.b) || 1,
      };
    };

    const update = () => {
      frame = null;
      const event = lastEvent;
      const cursor = event ? readCursor(event) : null;
      if (!cursor) return;

      // after the 1st click: the disc follows the cursor, axes snapped
      if (pendingRef.current) {
        const candidates = (annotationsRef.current ?? [])
          .filter((a) => isNomenclatureItem(a) && a.labelPoint)
          .map((a) => a.labelPoint);
        const snap = event.shiftKey
          ? { ...cursor.point, snapX: null, snapY: null }
          : getNomenclatureAxisSnap(
              cursor.point,
              candidates,
              AXIS_SNAP_SCREEN_PX / cursor.scale
            );
        const center = { x: snap.x, y: snap.y };
        setGhost(center);
        setNomenclatureGuide({ center, snapX: snap.snapX, snapY: snap.snapY });
        return;
      }

      // before: the annotation under the cursor (its label chip names it too)
      const group = groupRef.current;
      const svg = group?.ownerSVGElement;
      const hit =
        svg && svg.contains(event.target)
          ? event.target.closest?.('[data-node-type="ANNOTATION"]')
          : null;
      const annotationId = hit?.dataset?.nodeId?.replace("label::", "") ?? null;
      const annotation = annotationId
        ? (annotationsRef.current ?? []).find((a) => a.id === annotationId)
        : null;
      if (!isNomenclatureTarget(annotation)) {
        hoverRef.current = null;
        setGlow(null);
        return;
      }
      hoverRef.current = { annotationId, target: cursor.point };
      setGlow(
        hit.dataset.nodeId === annotationId
          ? hit
          : (svg.querySelector(
              `[data-node-type="ANNOTATION"][data-node-id="${CSS.escape(annotationId)}"]`
            ) ?? hit)
      );
    };

    const onMove = (event) => {
      lastEvent = event;
      if (frame == null) frame = requestAnimationFrame(update);
    };

    const place = async ({ annotationId, target }, center) => {
      const table = nomenclatureRef.current;
      const imageSize = table?.imageSize;
      if (!table || !imageSize?.width || !imageSize?.height) {
        dispatch(
          setToaster({
            message: ERROR_LABELS[ADD_NOMENCLATURE_ITEM_ERROR.NO_NOMENCLATURE],
            severity: "warning",
          })
        );
        return;
      }
      const normalize = (p) => ({
        x: p.x / imageSize.width,
        y: p.y / imageSize.height,
      });
      try {
        const result = await addNomenclatureItemService({
          nomenclatureId: table.id,
          targetAnnotationId: annotationId,
          targetPoint: normalize(target),
          labelPoint: normalize(center),
        });
        if (result.status !== "done") {
          dispatch(
            setToaster({
              message:
                ERROR_LABELS[result.reason] ?? "L'item n'a pas pu être ajouté",
              severity: "warning",
            })
          );
          return;
        }
        dispatch(triggerAnnotationsUpdate());
      } catch (error) {
        console.error("[nomenclatures] item not added", error);
        dispatch(
          setToaster({
            message: "L'item n'a pas pu être ajouté",
            severity: "error",
          })
        );
      }
    };

    const unregister = registerNomenclatureItemHandlers({
      onClick: () => {
        const current = pendingRef.current;
        if (!current) {
          // 1st click: the annotation under the cursor
          const hover = hoverRef.current;
          if (!hover) return;
          setGlow(null);
          hoverRef.current = null;
          pendingRef.current = hover;
          setPending(hover);
          setGhost(hover.target);
          return;
        }
        // 2nd click: the disc where it is shown
        const center = ghostCenterRef.current ?? current.target;
        reset();
        place(current, center);
      },
      onCancel: () => {
        if (!pendingRef.current) return false;
        reset();
        return true;
      },
    });

    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (frame != null) cancelAnimationFrame(frame);
      unregister();
      reset();
    };
  }, [armed, dispatch]);

  // effects — the crosshair of a dragged disc ends with the gesture

  useEffect(() => {
    if (armed) return undefined;
    const onUp = () => setNomenclatureGuide(null);
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, [armed]);

  // render

  const guideLine = (key, snapped, coords) => (
    <line
      key={key}
      {...coords}
      stroke={snapped ? AXIS_SNAP_COLOR : "#000000"}
      strokeOpacity={snapped ? 1 : 0.35}
      strokeWidth={1}
      strokeDasharray={snapped ? undefined : "4 4"}
      vectorEffect="non-scaling-stroke"
    />
  );

  return (
    <g ref={groupRef} style={{ pointerEvents: "none" }}>
      {guide?.center && (
        <>
          {guideLine("h", Boolean(guide.snapY), {
            x1: guide.center.x - GUIDE_REACH,
            x2: guide.center.x + GUIDE_REACH,
            y1: guide.center.y,
            y2: guide.center.y,
          })}
          {guideLine("v", Boolean(guide.snapX), {
            x1: guide.center.x,
            x2: guide.center.x,
            y1: guide.center.y - GUIDE_REACH,
            y2: guide.center.y + GUIDE_REACH,
          })}
        </>
      )}
      {armed && pending && ghostCenter && nomenclature && (
        <NodeNomenclatureItemStatic
          ghost
          containerK={containerK}
          annotation={{
            id: "nomenclature-item-ghost",
            targetPoint: pending.target,
            labelPoint: ghostCenter,
            nomenclatureNumber: ghostNumber,
            pageFormat: nomenclature.pageFormat,
            imageLongSidePx: nomenclature.imageLongSidePx,
            pagePxPerPt: nomenclature.pagePxPerPt,
          }}
        />
      )}
    </g>
  );
}
