import { useMemo } from "react";

import useAnnotationsV2 from "./useAnnotationsV2";
import useAnnotationTemplates from "./useAnnotationTemplates";

import getAnnotationTemplateMainQtyLabel from "../utils/getAnnotationTemplateMainQtyLabel";

// Rows of the phone « Gabarits » sheet (SheetAnnotationTemplatesSoloPhone):
// the annotation templates that have annotations in the selected scope, in
// the templates order, each with its count and its main quantity.
//
// The solo is ignored (`ignoreSolo`): soloing a template must not empty the
// other rows. Eye-hidden templates are left out — a solo cannot show them.
//
// → [{ id, label, groupLabel, color, count, qtyLabel }] (undefined while
//   loading).
export default function useAnnotationTemplateSoloRows({ enabled = true } = {}) {
  // data

  const annotations = useAnnotationsV2({
    caller: "useAnnotationTemplateSoloRows",
    enabled,
    filterBySelectedScope: true,
    hideBaseMapAnnotations: true,
    withQties: true,
    ignoreSolo: true,
  });
  const annotationTemplates = useAnnotationTemplates({ skip: !enabled });

  // main

  return useMemo(() => {
    if (!annotations || !annotationTemplates) return undefined;

    const statsById = {};
    for (const annotation of annotations) {
      const templateId = annotation?.annotationTemplateId;
      // mesh cells are children already represented by their parent
      if (!templateId || annotation.isMeshCell) continue;
      const stats = (statsById[templateId] ??= {
        unit: 0,
        length: 0,
        surface: 0,
        layoutLength: 0,
      });
      stats.unit += 1;
      const qties = annotation.qties;
      if (!qties?.enabled) continue;
      const length = qties.lengthDeveloped ?? qties.length;
      const surface = qties.surfaceDeveloped ?? qties.surface;
      if (Number.isFinite(length)) stats.length += length;
      if (Number.isFinite(surface)) stats.surface += surface;
      if (Number.isFinite(qties.layoutLength)) {
        stats.layoutLength += qties.layoutLength;
      }
    }

    return annotationTemplates
      .filter((template) => statsById[template.id] && !template.hidden)
      .map((template) => ({
        id: template.id,
        label: template.label ?? "",
        groupLabel: template.groupLabel?.trim() || null,
        color: template.fillColor ?? template.strokeColor ?? null,
        count: statsById[template.id].unit,
        qtyLabel: getAnnotationTemplateMainQtyLabel(
          template,
          statsById[template.id]
        ),
      }));
  }, [annotations, annotationTemplates]);
}
