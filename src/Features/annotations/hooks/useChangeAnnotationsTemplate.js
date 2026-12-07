import { useMemo } from "react";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useAnnotationTemplates from "./useAnnotationTemplates";
import useUpdateAnnotations from "./useUpdateAnnotations";

import getAnnotationTemplateChangeUpdates from "../utils/getAnnotationTemplateChangeUpdates";
import { isTemplateCompatibleWithAnnotation } from "./useAnnotationTemplateCandidates";

// The rows of `annotations` that may switch to `template` (same drawing
// shape — a template is a style preset, it never rebuilds the geometry).
// Pure: shared by the pickers (row suffix « · n ») and the batch change.
// `templatesById` (Map): the full template rows, used to resolve each row's
// current template (raw DB records carry no `annotationTemplate`) — needed by
// the « same listing » rule (changeTemplateInSameListing).
export function getTemplateChangeTargets(
  annotations,
  template,
  { templatesById } = {}
) {
  return (annotations ?? []).filter((a) =>
    isTemplateCompatibleWithAnnotation(a, template, {
      variant: "sameType",
      currentTemplate:
        templatesById?.get(a.annotationTemplateId) ??
        a.annotationTemplate ??
        null,
    })
  );
}

// Map id -> template row of the project, for getTemplateChangeTargets.
export function useAnnotationTemplatesById() {
  const annotationTemplates = useAnnotationTemplates();
  return useMemo(
    () => new Map((annotationTemplates ?? []).map((t) => [t.id, t])),
    [annotationTemplates]
  );
}

// Batch sibling of useChangeAnnotationTemplate: applies `template` to the
// compatible rows of `annotations` (resolved rows or raw DB records) in one
// write. Diff-only patch per row (getAnnotationTemplateChangeUpdates): the
// template fields the merge actually changed, the new template's ids and
// lock set, `type` only when it changes, a templateless row becomes a regular
// listing annotation. Incompatible rows of a mixed selection are left
// untouched. `componentItemsEnabled`: when `template` is a component, the
// items each row (a new source) generates — see useComponentsSync. Returns
// the number of updated rows.
export default function useChangeAnnotationsTemplate() {
  const mainBaseMap = useMainBaseMap();
  const updateAnnotations = useUpdateAnnotations();
  const templatesById = useAnnotationTemplatesById();

  return async function changeAnnotationsTemplate(
    annotations,
    template,
    { baseMap, componentItemsEnabled } = {}
  ) {
    if (!template) return 0;
    const updates = getTemplateChangeTargets(annotations, template, {
      templatesById,
    })
      .map((annotation) =>
        getAnnotationTemplateChangeUpdates({
          annotation,
          template,
          baseMap: baseMap ?? mainBaseMap,
        })
      )
      .filter(Boolean)
      .map((update) =>
        componentItemsEnabled ? { ...update, componentItemsEnabled } : update
      );
    if (updates.length > 0) await updateAnnotations(updates);
    return updates.length;
  };
}
