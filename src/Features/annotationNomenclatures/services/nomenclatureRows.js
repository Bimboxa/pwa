import db from "App/db/db";

import {
  isNomenclatureItem,
  isNomenclatureTable,
} from "../utils/nomenclaturePredicates";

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
