import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import {
  buildMappingRels,
  deleteHostPartRowsInTx,
  loadHostPartsContext,
} from "./hostPartRows";
import planHostPartsSync, {
  isEmptyHostPartsPlan,
} from "../utils/planHostPartsSync";

/**
 * Makes the annotations painted on the parts of a host follow it (see
 * utils/planHostPartsSync): refs / snapshot refreshed, a split part gets a
 * copy of its child per extra piece, a part that is gone loses its child.
 * A host that is deleted or no longer a polygon loses all of them. A copy of
 * a child (own points) is detached: it loses its tags.
 *
 * Derived rows: one transaction without undo entry (tx.skipUndo) — undoing
 * the edit of the host re-derives them (useHostPartsSync).
 *
 * Returns true when something was written.
 */
export default async function applyHostPartsSyncService({ hostId }) {
  const { host, model, children } = await loadHostPartsContext(hostId);
  if (!children.length) return false;
  const plan = planHostPartsSync({ model, children });
  if (isEmptyHostPartsPlan(plan)) return false;

  const childById = new Map(children.map((child) => [child.id, child]));
  const templateIds = [
    ...new Set(
      plan.creates
        .map((c) => childById.get(c.fromId)?.annotationTemplateId)
        .filter(Boolean)
    ),
  ];
  const templates = templateIds.length
    ? await db.annotationTemplates.bulkGet(templateIds)
    : [];
  const templateById = new Map(templates.filter(Boolean).map((t) => [t.id, t]));

  const rowsToAdd = [];
  const relsToAdd = [];
  for (const { fromId, fields } of plan.creates) {
    const source = childById.get(fromId);
    if (!source) continue;
    const id = nanoid();
    const row = { ...source, ...fields, id };
    delete row.createdAt;
    delete row.updatedAt;
    rowsToAdd.push(row);
    relsToAdd.push(
      ...buildMappingRels({
        annotationId: id,
        projectId: source.projectId ?? host?.projectId,
        template: templateById.get(source.annotationTemplateId),
      })
    );
  }

  await db.transaction(
    "rw",
    db.annotations,
    db.relAnnotationMappingCategory,
    async (tx) => {
      tx.skipUndo = true;
      await deleteHostPartRowsInTx(plan.deleteIds);
      if (plan.detachIds.length) {
        await db.annotations.bulkUpdate(
          plan.detachIds.map((id) => ({
            key: id,
            changes: {
              autoCreatedFrom: null,
              autoGenKind: null,
              hostPart: null,
            },
          }))
        );
      }
      if (plan.updates.length) {
        await db.annotations.bulkUpdate(
          plan.updates.map(({ id, changes }) => ({ key: id, changes }))
        );
      }
      if (rowsToAdd.length) await db.annotations.bulkAdd(rowsToAdd);
      if (relsToAdd.length)
        await db.relAnnotationMappingCategory.bulkAdd(relsToAdd);
    }
  );
  return true;
}
