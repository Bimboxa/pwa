import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import { DEFAULT_POINTER_STYLE } from "../constants/nomenclatureConstants";
import { resolveNomenclatureRow } from "../utils/nomenclatureTable";
import {
  getNomenclatureKey,
  isNomenclatureTable,
  isNomenclatureTarget,
} from "../utils/nomenclaturePredicates";

export const ADD_NOMENCLATURE_ITEM_ERROR = {
  NO_NOMENCLATURE: "NO_NOMENCLATURE",
  NO_TARGET: "NO_TARGET",
  TABLE_FULL: "TABLE_FULL",
};

// Adds an item to a nomenclature: the disc pointing at `targetPoint` on the
// annotation `targetAnnotationId`, and — when the nomenclature has no row
// for the template of that annotation yet — its row (next number +
// template name). Every annotation of a template shares the row, so the
// number.
//
// `targetPoint` / `labelPoint`: NORMALIZED coordinates of the base map
// (LABEL storage, no db.points row).
//
// One transaction: the table and the item land together (one undo step
// per table).
//   → { status: "done", itemId, number } | { status: "refused", reason }
export default async function addNomenclatureItemService({
  nomenclatureId,
  targetAnnotationId,
  targetPoint,
  labelPoint,
}) {
  const refused = (reason) => ({ status: "refused", reason });

  const [nomenclature, target] = await Promise.all([
    db.annotations.get(nomenclatureId),
    db.annotations.get(targetAnnotationId),
  ]);
  if (!isNomenclatureTable(nomenclature) || nomenclature.deletedAt) {
    return refused(ADD_NOMENCLATURE_ITEM_ERROR.NO_NOMENCLATURE);
  }
  if (!isNomenclatureTarget(target) || target.deletedAt) {
    return refused(ADD_NOMENCLATURE_ITEM_ERROR.NO_TARGET);
  }

  const template = target.annotationTemplateId
    ? await db.annotationTemplates.get(target.annotationTemplateId)
    : null;

  const resolved = resolveNomenclatureRow({
    table: nomenclature.table,
    nomenclature: nomenclature.nomenclature,
    key: getNomenclatureKey(target),
    designation: template?.label ?? target.label ?? "",
  });
  if (!resolved) return refused(ADD_NOMENCLATURE_ITEM_ERROR.TABLE_FULL);

  // The item lives where its nomenclature lives (base map, scope, listing,
  // layer): it is shown, exported and deleted with the same rules.
  const item = {
    id: nanoid(),
    type: "LABEL",
    isNomenclatureItem: true,
    nomenclatureId: nomenclature.id,
    nomenclatureRowId: resolved.rowId,
    targetAnnotationId: target.id,
    pointerStyle: DEFAULT_POINTER_STYLE,
    label: resolved.number,
    targetPoint: { x: targetPoint.x, y: targetPoint.y },
    labelPoint: { x: labelPoint.x, y: labelPoint.y },
    baseMapId: nomenclature.baseMapId,
    projectId: nomenclature.projectId,
    listingId: nomenclature.listingId ?? null,
    ...(nomenclature.scopeId ? { scopeId: nomenclature.scopeId } : {}),
    ...(nomenclature.isTemplateless ? { isTemplateless: true } : {}),
    ...(nomenclature.annotationTemplateId
      ? { annotationTemplateId: nomenclature.annotationTemplateId }
      : {}),
    ...(nomenclature.layerId ? { layerId: nomenclature.layerId } : {}),
  };

  await db.transaction("rw", db.annotations, async () => {
    if (resolved.created) {
      await db.annotations.update(nomenclature.id, {
        table: resolved.table,
        nomenclature: resolved.nomenclature,
      });
    }
    await db.annotations.add(item);
  });

  return { status: "done", itemId: item.id, number: resolved.number };
}
