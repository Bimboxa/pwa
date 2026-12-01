import { nanoid } from "@reduxjs/toolkit";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import db from "App/db/db";
import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";

import collectComponentChildren from "./collectComponentChildren";
import { deleteComponentChildRowsInTx } from "./deleteComponentChildrenService";
import { COMPONENT_ITEM_TYPE_STRIP } from "../constants/componentConstants";
import getComponentChildSpecs, {
  getComponentChildKeyOfRow,
} from "../utils/getComponentChildSpecs";
import getComponentItems from "../utils/getComponentItems";
import getComponentSignature from "../utils/getComponentSignature";
import isComponentTemplate from "../utils/isComponentTemplate";

function parseMappingCategory(entry) {
  if (!entry) return null;
  if (typeof entry === "string") {
    const parts = entry.split(":");
    if (parts.length !== 2) return null;
    const [nomenclatureKey, categoryKey] = parts.map((s) => s.trim());
    if (!nomenclatureKey || !categoryKey) return null;
    return { nomenclatureKey, categoryKey };
  }
  if (entry.nomenclatureKey && entry.categoryKey) return entry;
  return null;
}

const sameValue = (a, b) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Only the keys whose value actually differs from the stored row.
function diffChanges(existing, next) {
  const changes = {};
  for (const [key, value] of Object.entries(next)) {
    if (!sameValue(existing[key], value)) changes[key] = value;
  }
  return changes;
}

// Winding sign (1 = positive signed area, see the polygon → band conversion
// of useCloneAnnotationAndEntity: the band of a closed line of orientation 1
// lies inside it) of the rings the band specs of a surface component follow,
// keyed by the `points` array of each spec.
async function getWindingSignByRing(specs) {
  const signByRing = new Map();
  const ringSpecs = specs.filter(
    (spec) => spec.ring && spec.type === COMPONENT_ITEM_TYPE_STRIP
  );
  if (!ringSpecs.length) return signByRing;
  const ids = [
    ...new Set(ringSpecs.flatMap((spec) => spec.points.map((ref) => ref.id))),
  ];
  const rows = await db.points.bulkGet(ids);
  const pointById = new Map(rows.filter(Boolean).map((p) => [p.id, p]));
  for (const spec of ringSpecs) {
    const pts = spec.points.map((ref) => pointById.get(ref.id)).filter(Boolean);
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const next = pts[(i + 1) % pts.length];
      area += pts[i].x * next.y - next.x * pts[i].y;
    }
    signByRing.set(spec.points, area >= 0 ? 1 : -1);
  }
  return signByRing;
}

/**
 * (Re)generates the children of a component from its source annotation (see
 * constants/componentConstants.js): the annotations of the ENABLED items of
 * the component template (utils/getComponentChildSpecs — one per item for a
 * line, one per item and per contour for a surface), built from the template
 * of the item and carrying the very point refs of the source (shared
 * db.points rows — nothing is copied, see docs/annotations/POINTS_STORAGE.md).
 *
 * Existing children are RECONCILED by `componentElementKey` (the id of their
 * template) + `componentElementPart` (the contour): updated in place, the others deleted — without their points,
 * which belong to the source. Everything lands in one transaction without
 * undo entry (tx.skipUndo): the rows are derived, undoing the source edit
 * re-derives them (useComponentsSync). The signature the rows were generated
 * from is stored on the source (`componentApplied`).
 *
 * Returns { count } or null when the annotation is not a component source.
 */
export default async function applyComponentService({ sourceId, dispatch }) {
  const source = await db.annotations.get(sourceId);
  if (!source || source.deletedAt || source.componentSourceAnnotationId)
    return null;

  const componentTemplate = source.annotationTemplateId
    ? await db.annotationTemplates.get(source.annotationTemplateId)
    : null;
  if (!isComponentTemplate(componentTemplate) || componentTemplate.deletedAt)
    return null;

  const itemTemplateIds = (componentTemplate.componentItems ?? [])
    .map((item) => item?.annotationTemplateId)
    .filter(Boolean);
  const [templateRows, existing] = await Promise.all([
    itemTemplateIds.length
      ? db.annotationTemplates.bulkGet(itemTemplateIds)
      : [],
    collectComponentChildren({
      sourceIds: [sourceId],
      projectId: source.projectId,
    }),
  ]);
  const templateById = new Map(
    templateRows.filter(Boolean).map((t) => [t.id, t])
  );
  const items = getComponentItems(
    componentTemplate,
    templateById,
    source.componentItemsEnabled
  );
  const signature = getComponentSignature({ source, items });

  // --- desired rows

  const specs = getComponentChildSpecs({ source, items });
  const windingSignByRing = await getWindingSignByRing(specs);
  const desired = specs.map((spec) => {
    const { template, type } = spec;
    const row = {
      ...getNewAnnotationPropsFromAnnotationTemplate(template),
      annotationTemplateProps: { label: template.label },
      projectId: source.projectId,
      baseMapId: source.baseMapId,
      listingId: template.listingId ?? source.listingId,
      layerId: source.layerId,
      type,
      closeLine: spec.closeLine,
      points: spec.points,
      // the segments deleted on the source stay deleted on its children
      hiddenSegmentsPointIds: spec.hiddenSegmentsPointIds,
      componentSourceAnnotationId: sourceId,
      componentElementKey: spec.key,
      componentElementPart: spec.part,
    };
    if (spec.cuts) row.cuts = spec.cuts;
    if (type === COMPONENT_ITEM_TYPE_STRIP) {
      // line source: side of the component's band, flipped for an "opposite"
      // item. Surface source: the surface side of the ring — inside the
      // exterior contour, outside a hole — from the winding of the ring.
      const side = spec.ring
        ? (windingSignByRing.get(spec.points) ?? 1) *
          (spec.ring === "HOLE" ? -1 : 1)
        : (source.stripOrientation ?? 1);
      row.stripOrientation = side * (spec.stripOrientation ?? 1);
    }
    return { template, row };
  });

  // --- reconcile with the existing rows (by element key)

  const existingByKey = new Map();
  const toDelete = [];
  for (const child of existing) {
    const childKey = getComponentChildKeyOfRow(child);
    if (!child.componentElementKey || existingByKey.has(childKey))
      toDelete.push(child);
    else existingByKey.set(childKey, child);
  }

  const annotationsToAdd = [];
  const annotationUpdates = [];
  const relsToAdd = [];
  const keptKeys = new Set();

  for (const { row, template } of desired) {
    const rowKey = getComponentChildKeyOfRow(row);
    const current = existingByKey.get(rowKey);
    const reusable =
      current &&
      current.annotationTemplateId === template.id &&
      current.type === row.type;
    if (reusable) {
      keptKeys.add(rowKey);
      const changes = diffChanges(current, row);
      if (Object.keys(changes).length)
        annotationUpdates.push({ key: current.id, changes });
      continue;
    }
    const id = nanoid();
    const added = { ...row, id };
    if (!added.componentElementPart) delete added.componentElementPart;
    annotationsToAdd.push(added);
    for (const entry of template.mappingCategories ?? []) {
      const mc = parseMappingCategory(entry);
      if (!mc) continue;
      relsToAdd.push({
        id: nanoid(),
        annotationId: id,
        projectId: row.projectId,
        nomenclatureKey: mc.nomenclatureKey,
        categoryKey: mc.categoryKey,
        source: "annotationTemplate",
      });
    }
  }
  for (const [key, child] of existingByKey) {
    if (!keptKeys.has(key)) toDelete.push(child);
  }

  const count = desired.length;
  const rowsChanged =
    annotationsToAdd.length > 0 ||
    annotationUpdates.length > 0 ||
    toDelete.length > 0;
  const stampChanged =
    source.componentApplied?.signature !== signature ||
    source.componentApplied?.count !== count;
  if (!rowsChanged && !stampChanged) return { count };

  // --- write

  await db.transaction(
    "rw",
    db.annotations,
    db.relAnnotationMappingCategory,
    async (tx) => {
      tx.skipUndo = true;
      await deleteComponentChildRowsInTx(toDelete);
      if (annotationsToAdd.length)
        await db.annotations.bulkAdd(annotationsToAdd);
      if (annotationUpdates.length)
        await db.annotations.bulkUpdate(annotationUpdates);
      if (relsToAdd.length)
        await db.relAnnotationMappingCategory.bulkAdd(relsToAdd);
      if (stampChanged) {
        const fresh = await db.annotations.get(sourceId);
        if (fresh && !fresh.deletedAt) {
          await db.annotations.update(sourceId, {
            componentApplied: { signature, count },
          });
        }
      }
    }
  );

  dispatch?.(triggerAnnotationsUpdate());
  return { count };
}
