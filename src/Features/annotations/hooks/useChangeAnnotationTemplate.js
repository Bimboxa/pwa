import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useUpdateAnnotation from "./useUpdateAnnotation";

import getAnnotationTemplateChangeUpdates from "../utils/getAnnotationTemplateChangeUpdates";

export default function useChangeAnnotationTemplate() {
  const baseMap = useMainBaseMap();
  const updateAnnotation = useUpdateAnnotation();

  // `componentItemsEnabled`: when `template` is a component, the items the
  // annotation (its new source) generates — see useComponentsSync.
  // `type`: forces the type of the row instead of the one the template change
  // resolves (2D template brush: POLYLINE / STRIP from the template's default
  // tool). The points are kept as is.
  // `label`: new label of the row (2D template brush: next auto number of
  // the template).
  return async function changeAnnotationTemplate(
    annotation,
    template,
    { componentItemsEnabled, type, label } = {}
  ) {
    // Diff-only patch: the annotation may be the resolved row (toolbar), so
    // its pixel geometry / derived fields must never be written back.
    const updates = getAnnotationTemplateChangeUpdates({
      annotation,
      template,
      baseMap,
    });
    if (!updates) return;
    if (type) {
      if (type !== annotation.type) updates.type = type;
      else delete updates.type;
    }
    if (label) updates.label = label;
    if (componentItemsEnabled) {
      updates.componentItemsEnabled = componentItemsEnabled;
    }

    await updateAnnotation(updates);
  };
}
