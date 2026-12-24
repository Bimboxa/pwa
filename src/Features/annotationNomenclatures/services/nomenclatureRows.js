import db from "App/db/db";

import {
  isNomenclatureItem,
  isNomenclatureTable,
} from "../utils/nomenclaturePredicates";
import removeNomenclatureRows from "../utils/removeNomenclatureRows";

const isLive = (row) => Boolean(row) && !row.deletedAt;

// Current label of the sources of nomenclature rows, by key (`T:<template
// id>` → label of the annotation template, `A:<annotation id>` → label of
// the annotation). A source that no longer exists has no entry.
export async function getNomenclatureSourceLabels(keys) {
  const templateIds = [];
  const annotationIds = [];
  for (const key of new Set(keys)) {
    if (key?.startsWith("T:")) templateIds.push(key.slice(2));
    else if (key?.startsWith("A:")) annotationIds.push(key.slice(2));
  }
  const [templates, annotations] = await Promise.all([
    templateIds.length ? db.annotationTemplates.bulkGet(templateIds) : [],
    annotationIds.length ? db.annotations.bulkGet(annotationIds) : [],
  ]);
  const labelsByKey = new Map();
  templates.filter(isLive).forEach((template) => {
    labelsByKey.set(`T:${template.id}`, template.label ?? "");
  });
  annotations.filter(isLive).forEach((annotation) => {
    labelsByKey.set(`A:${annotation.id}`, annotation.label ?? "");
  });
  return labelsByKey;
}

// Items that go with the annotations being deleted (rows, any type):
// - the items of a deleted nomenclature;
// - the items pointing at a deleted annotation (their host).
// Returns the live item rows not already in `annotations`.
export async function collectNomenclatureItemsToDelete({ annotations }) {
  const rows = (annotations ?? []).filter(Boolean);
  const ids = new Set(rows.map((a) => a.id));
  // an item hosts nothing: a deletion of items only cascades nowhere
  const hosts = rows.filter((a) => !isNomenclatureItem(a));
  if (hosts.length === 0) return [];
  const nomenclatureIds = new Set(
    hosts.filter(isNomenclatureTable).map((a) => a.id)
  );
  const baseMapIds = [
    ...new Set(hosts.map((a) => a.baseMapId).filter(Boolean)),
  ];
  if (baseMapIds.length === 0) return [];

  const candidates = await db.annotations
    .where("baseMapId")
    .anyOf(baseMapIds)
    .toArray();
  return candidates.filter(
    (a) =>
      isLive(a) &&
      isNomenclatureItem(a) &&
      !ids.has(a.id) &&
      (nomenclatureIds.has(a.nomenclatureId) || ids.has(a.targetAnnotationId))
  );
}

// Rows of the nomenclatures left without any item by the deletion of
// `annotations` (the whole deletion set, cascaded items included): they go
// with their last item.
//   → [{ id, changes: { table, nomenclature } }] to write on db.annotations
//     (same transaction / undo group as the deletion)
export async function collectNomenclatureRowRemovals({ annotations }) {
  const rows = (annotations ?? []).filter(Boolean);
  const deletedIds = new Set(rows.map((a) => a.id));
  // nomenclatureId → rows losing an item (the deleted tables are skipped)
  const rowIdsByNomenclatureId = new Map();
  for (const a of rows) {
    if (!isNomenclatureItem(a) || !a.nomenclatureId || !a.nomenclatureRowId)
      continue;
    if (deletedIds.has(a.nomenclatureId)) continue;
    if (!rowIdsByNomenclatureId.has(a.nomenclatureId))
      rowIdsByNomenclatureId.set(a.nomenclatureId, new Set());
    rowIdsByNomenclatureId.get(a.nomenclatureId).add(a.nomenclatureRowId);
  }
  if (rowIdsByNomenclatureId.size === 0) return [];

  const nomenclatures = (
    await db.annotations.bulkGet([...rowIdsByNomenclatureId.keys()])
  ).filter((a) => isLive(a) && isNomenclatureTable(a));
  if (nomenclatures.length === 0) return [];

  // rows still read by a surviving item
  const baseMapIds = [
    ...new Set(nomenclatures.map((a) => a.baseMapId).filter(Boolean)),
  ];
  const candidates = baseMapIds.length
    ? await db.annotations.where("baseMapId").anyOf(baseMapIds).toArray()
    : [];
  const usedRowKeys = new Set(
    candidates
      .filter(
        (a) => isLive(a) && isNomenclatureItem(a) && !deletedIds.has(a.id)
      )
      .map((a) => `${a.nomenclatureId}|${a.nomenclatureRowId}`)
  );

  const out = [];
  for (const nomenclature of nomenclatures) {
    const rowIds = [...rowIdsByNomenclatureId.get(nomenclature.id)].filter(
      (rowId) => !usedRowKeys.has(`${nomenclature.id}|${rowId}`)
    );
    if (rowIds.length === 0) continue;
    const changes = removeNomenclatureRows({
      table: nomenclature.table,
      nomenclature: nomenclature.nomenclature,
      rowIds,
    });
    if (changes) out.push({ id: nomenclature.id, changes });
  }
  return out;
}
