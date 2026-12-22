import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setSelectedListingId } from "Features/listings/listingsSlice";
import {
  setEnabledDrawingMode,
  setTemplatePickBase,
  setTemplatePickSource,
} from "Features/mapEditor/mapEditorSlice";

import db from "App/db/db";

import getNewAnnotationPropsFromAnnotationTemplate, {
  REMEMBERABLE_DRAFT_KEYS,
} from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import {
  findTemplatePickSourceAnnotation,
  getTemplatePickAppliedKey,
  getTemplatePickDrawingMode,
  isTemplatePickDraft,
  selectTemplatePickOffered,
} from "Features/mapEditor/utils/drawTemplatePick";

// Ids of the annotations under a client position, topmost first.
function getAnnotationIdsAt(clientPos) {
  if (!clientPos) return [];
  const ids = [];
  for (const el of document.elementsFromPoint(clientPos.x, clientPos.y)) {
    const id = el.closest?.('[data-node-type="ANNOTATION"]')?.dataset?.nodeId;
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

// Draft taking the template (or the style, for a templateless annotation)
// and the type of `source`. Null when its template / row is gone.
async function buildAppliedDraft(source, state) {
  if (source.annotationTemplateId) {
    const template = await db.annotationTemplates.get(
      source.annotationTemplateId
    );
    if (!template) return null;
    return {
      ...getNewAnnotationPropsFromAnnotationTemplate(
        template,
        state.mapEditor.draftPropsByTemplateId?.[template.id]
      ),
      type: source.type,
    };
  }
  const row = await db.annotations.get(source.annotationId);
  if (!row) return null;
  const style = {};
  for (const key of REMEMBERABLE_DRAFT_KEYS) {
    if (row[key] !== undefined && row[key] !== null) style[key] = row[key];
  }
  return {
    ...getTemplatelessDraft(
      source.type === "POLYGON" ? "POLYGON" : "POLYLINE",
      style,
      { drawn: true }
    ),
    type: source.type,
  };
}

// ---------------------------------------------------------------------------
// useDrawTemplatePick — « Gabarit » section of the drawing helper (2D).
//
// - First point of a templateless line / surface / pencil draw: the
//   annotation under it becomes mapEditor.templatePickSource.
// - Switch on (G) with a source: the draft takes its template and type
//   (mapEditor.templatePickBase keeps what to restore).
// - Switch off, or draw ended (commit / cancel): the default draft is back.
//
// `isActiveViewer`: two map editors can be mounted at once — only the
// displayed one writes the shared state.
// ---------------------------------------------------------------------------
export default function useDrawTemplatePick({
  drawingPointsCount,
  drawingPointsRef,
  annotationsRef,
  isActiveViewer,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  const enabled = useSelector((s) => s.mapEditor.templatePickEnabled);
  const source = useSelector((s) => s.mapEditor.templatePickSource);

  // Client position of the last press: the click that placed the first point.
  const lastPressRef = useRef(null);
  useEffect(() => {
    const onPointerDown = (e) => {
      lastPressRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  // effect - source: the annotation under the first point

  const hasFirstPoint = drawingPointsCount > 0;
  const detectTokenRef = useRef(0);
  useEffect(() => {
    if (!isActiveViewer) return;
    const token = ++detectTokenRef.current;
    if (!hasFirstPoint) {
      if (store.getState().mapEditor.templatePickSource) {
        dispatch(setTemplatePickSource(null));
      }
      return;
    }
    if (!selectTemplatePickOffered(store.getState())) return;
    const annotation = findTemplatePickSourceAnnotation({
      firstPoint: drawingPointsRef.current?.[0],
      annotations: annotationsRef.current,
      hitIds: getAnnotationIdsAt(lastPressRef.current),
    });
    if (!annotation) return;

    (async () => {
      const template = annotation.annotationTemplateId
        ? await db.annotationTemplates.get(annotation.annotationTemplateId)
        : null;
      // An annotation whose template was deleted has nothing to give.
      if (annotation.annotationTemplateId && !template) return;
      if (token !== detectTokenRef.current) return;
      dispatch(
        setTemplatePickSource({
          annotationId: annotation.id,
          annotationTemplateId: template?.id ?? null,
          listingId: template?.listingId ?? null,
          type: annotation.type,
          label: template?.label ?? null,
          color:
            template?.fillColor ??
            template?.strokeColor ??
            annotation.fillColor ??
            annotation.strokeColor ??
            null,
        })
      );
    })();
  }, [hasFirstPoint, isActiveViewer]);

  // effect - apply the source to the draft / restore the default draft

  const applyTokenRef = useRef(0);
  useEffect(() => {
    if (!isActiveViewer) return;
    const token = ++applyTokenRef.current;
    const state = store.getState();
    const base = state.mapEditor.templatePickBase;
    const drawingMode = state.mapEditor.enabledDrawingMode;
    const shouldApply = Boolean(enabled && source && drawingMode);

    if (!shouldApply) {
      if (!base) return;
      // Restored only while the applied draft is still the armed one.
      const draft = state.annotations.newAnnotation;
      if (drawingMode && getTemplatePickAppliedKey(draft) === base.appliedKey) {
        dispatch(setNewAnnotation(base.draft));
        if (drawingMode !== base.drawingMode) {
          dispatch(setEnabledDrawingMode(base.drawingMode));
        }
        if (state.listings.selectedListingId !== base.selectedListingId) {
          dispatch(setSelectedListingId(base.selectedListingId));
        }
      }
      dispatch(setTemplatePickBase(null));
      return;
    }

    if (base) return;
    if (!isTemplatePickDraft(state.annotations.newAnnotation)) return;

    (async () => {
      const draft = await buildAppliedDraft(source, state);
      if (!draft || token !== applyTokenRef.current) return;
      const current = store.getState();
      const currentMode = current.mapEditor.enabledDrawingMode;
      const currentDraft = current.annotations.newAnnotation;
      if (!currentMode || !isTemplatePickDraft(currentDraft)) return;

      dispatch(
        setTemplatePickBase({
          draft: currentDraft,
          drawingMode: currentMode,
          selectedListingId: current.listings.selectedListingId ?? null,
          appliedKey: getTemplatePickAppliedKey(draft),
        })
      );
      // A template draft is committed in the selected listing.
      if (source.listingId) dispatch(setSelectedListingId(source.listingId));
      dispatch(setNewAnnotation(draft));
      const nextMode = getTemplatePickDrawingMode(currentMode, source.type);
      if (nextMode !== currentMode) dispatch(setEnabledDrawingMode(nextMode));
    })();
  }, [enabled, source, isActiveViewer]);
}
