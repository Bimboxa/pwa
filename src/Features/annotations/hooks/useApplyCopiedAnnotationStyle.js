import { useCallback } from "react";
import { useDispatch, useStore } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useUpdateAnnotation from "./useUpdateAnnotation";
import { isTemplateCompatibleWithAnnotation } from "./useAnnotationTemplateCandidates";

import getAnnotationTemplateChangeUpdates from "../utils/getAnnotationTemplateChangeUpdates";
import getAnnotationTemplateProps from "../utils/getAnnotationTemplateProps";
import getEffectiveAnnotationType from "../utils/getEffectiveAnnotationType";

import db from "App/db/db";

const isSet = (v) => v !== null && v !== undefined;

// « Copier le style » brush armed from ToolbarEditAnnotation
// (COPY_ANNOTATION_STYLE mode): the action of a click on an annotation, in
// the 2D editor (InteractionLayer `onCopyStyleClick`) and in the 3D one
// (MainThreedEditor handleClick).
//
// The copied values (mapEditor.copiedAnnotationStyle) and the params to apply
// (mapEditor.copyAnnotationStyleFields) are read at click time from the store.
// The target is read from Dexie (raw row) and ONE diff-only patch is written:
//   - template: same path as the toolbar's template dropdown
//     (getAnnotationTemplateChangeUpdates); a template of another geometry
//     family / listing-restricted is skipped with a toaster, the other params
//     are still applied;
//   - offsetZ / height / strokeWidth (+ unit): written after the template
//     patch; a field locked by the resulting template (overrideFields) is
//     skipped (the template value wins at read time), the thickness only
//     applies to POLYLINE / STRIP rows (like the « Ep. » field).
export default function useApplyCopiedAnnotationStyle() {
  const dispatch = useDispatch();
  const store = useStore();
  const baseMap = useMainBaseMap();
  const updateAnnotation = useUpdateAnnotation();

  return useCallback(
    async (annotationId) => {
      const { copiedAnnotationStyle: copied, copyAnnotationStyleFields } =
        store.getState().mapEditor;
      if (!copied || !annotationId) return;
      if (annotationId === copied.sourceAnnotationId) return;
      const fields = copyAnnotationStyleFields ?? {};

      try {
        const annotation = await db.annotations.get(annotationId);
        if (!annotation) return;

        let patch = {};
        let overrideFields = null;
        let type = getEffectiveAnnotationType(annotation);

        const currentTemplate = annotation.annotationTemplateId
          ? await db.annotationTemplates.get(annotation.annotationTemplateId)
          : null;
        overrideFields =
          getAnnotationTemplateProps(currentTemplate).overrideFields ?? null;

        // template
        if (
          fields.annotationTemplate &&
          copied.annotationTemplateId &&
          copied.annotationTemplateId !== annotation.annotationTemplateId
        ) {
          const template = await db.annotationTemplates.get(
            copied.annotationTemplateId
          );
          const compatible = isTemplateCompatibleWithAnnotation(
            annotation,
            template,
            { variant: "sameType", currentTemplate }
          );
          if (!compatible) {
            dispatch(
              setToaster({
                message: "Gabarit incompatible avec cette annotation",
                severity: "warning",
              })
            );
          } else {
            const updates = getAnnotationTemplateChangeUpdates({
              annotation,
              template,
              baseMap,
            });
            if (updates) {
              patch = { ...updates };
              overrideFields =
                getAnnotationTemplateProps(template).overrideFields ?? null;
              type = updates.type ?? type;
            }
          }
        }

        const isLocked = (f) =>
          Array.isArray(overrideFields) && overrideFields.includes(f);
        const setField = (key, value) => {
          if (!isSet(value) || isLocked(key)) return;
          if (value === annotation[key] && !(key in patch)) return;
          patch[key] = value;
        };

        // geometry params
        if (fields.offsetZ) setField("offsetZ", copied.offsetZ);
        if (fields.height) setField("height", copied.height);
        if (
          fields.width &&
          ["POLYLINE", "STRIP"].includes(type) &&
          !isLocked("strokeWidth")
        ) {
          setField("strokeWidth", copied.strokeWidth);
          if (isSet(copied.strokeWidth)) {
            setField("strokeWidthUnit", copied.strokeWidthUnit);
          }
        }

        delete patch.id;
        if (Object.keys(patch).length === 0) return;
        await updateAnnotation({ id: annotation.id, ...patch });
      } catch (err) {
        console.warn("[copyAnnotationStyle] click failed", err);
        dispatch(
          setToaster({
            message: "Le style n'a pas pu être appliqué à l'annotation",
            severity: "error",
          })
        );
      }
    },
    [store, dispatch, baseMap, updateAnnotation]
  );
}
