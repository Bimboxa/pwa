import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import db from "App/db/db";

import useRelsBusinessObjectAnnotation from "Features/businessObjects/hooks/useRelsBusinessObjectAnnotation";
import useUpdateBusinessObject from "Features/businessObjects/hooks/useUpdateBusinessObject";

// Read / write of the "name" of an annotation, i.e. the text its label shows.
// Returns { fieldLabel, value, commit(text) }.
//
// The name is `annotation.label`, except where another record is the single
// source of truth:
// - DETAIL annotations linked to a detail baseMap edit the baseMap's
//   detailRef (same redirection as the inline bubble edit in
//   NodeDetailStatic).
// - MAIN annotations of a located business object edit the OBJECT's name:
//   the displayed label is derived from it (useAnnotationsV2 override).
// - A section mark (BASE_MAP_LINK) located on a vertical base map edits its
//   SOURCE mark's label: the clone stores none and displays the source's one.
export default function useAnnotationLabelEdit(annotation) {
  const dispatch = useDispatch();

  // data

  const detailBaseMapId =
    annotation?.type === "DETAIL" ? annotation?.detailBaseMapId : null;
  const detailBaseMap = useLiveQuery(
    async () => (detailBaseMapId ? db.baseMaps.get(detailBaseMapId) : null),
    [detailBaseMapId]
  );

  // data — main business object (rel flagged isMain on this annotation)

  const { value: rels } = useRelsBusinessObjectAnnotation({
    annotationId: annotation?.id,
  });
  const mainBusinessObjectId =
    rels?.find((r) => r.isMain)?.businessObjectId ?? null;
  const businessObjectsUpdatedAt = useSelector(
    (s) => s.businessObjects?.businessObjectsUpdatedAt
  );
  const mainBusinessObjectRow = useLiveQuery(
    async () =>
      mainBusinessObjectId
        ? db.businessObjects.get(mainBusinessObjectId)
        : null,
    [mainBusinessObjectId, businessObjectsUpdatedAt]
  );
  const mainBusinessObject =
    mainBusinessObjectRow && !mainBusinessObjectRow.deletedAt
      ? mainBusinessObjectRow
      : null;
  const updateBusinessObject = useUpdateBusinessObject();

  // helpers — section mark: the label lives on the source mark

  const isSectionMark = annotation?.type === "BASE_MAP_LINK";
  const sectionMarkSourceId = isSectionMark
    ? (annotation.sourceLinkAnnotationId ?? annotation.id)
    : null;
  const sectionMarkLabel = isSectionMark
    ? ((annotation.sourceLinkAnnotationId
        ? annotation.sourceLinkLabel
        : annotation.label) ?? "")
    : "";

  // helpers

  let fieldLabel = "Etiquette";
  let value = annotation?.label ?? "";
  if (detailBaseMapId) {
    fieldLabel = "Référence";
    value = detailBaseMap?.detailRef ?? "";
  } else if (mainBusinessObject) {
    fieldLabel = "Nom de l'ouvrage";
    value = mainBusinessObject.label ?? "";
  } else if (isSectionMark) {
    fieldLabel = "Repère de coupe";
    value = sectionMarkLabel;
  }

  // handlers

  async function commit(label) {
    if (!annotation?.id) return;
    if (detailBaseMapId) {
      if ((detailBaseMap?.detailRef ?? "") === label) return;
      await db.baseMaps.update(detailBaseMapId, {
        detailRef: label.trim() || null,
      });
      dispatch(triggerEntitiesTableUpdate("baseMaps"));
      return;
    }
    if (mainBusinessObject) {
      const next = label.trim();
      if (!next || next === mainBusinessObject.label) return;
      await updateBusinessObject(mainBusinessObject.id, { label: next });
      return;
    }
    if (sectionMarkSourceId) {
      const next = label.trim();
      if (next === sectionMarkLabel) return;
      await db.annotations.update(sectionMarkSourceId, { label: next });
      dispatch(triggerAnnotationsUpdate());
      return;
    }
    if ((annotation.label ?? "") === label) return;
    await db.annotations.update(annotation.id, { label });
    dispatch(triggerAnnotationsUpdate());
  }

  return { fieldLabel, value, commit };
}
