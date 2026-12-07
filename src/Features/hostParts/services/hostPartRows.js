import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import buildHostPartsModel from "../utils/buildHostPartsModel";
import isHostPartAnnotation from "../utils/isHostPartAnnotation";

// Shared Dexie helpers of the host parts (see constants/hostPartConstants).

const isLive = (row) => Boolean(row) && !row.deletedAt;

// Live annotations painted on the parts of the given hosts. `baseMapIds`
// (a child lives on the base map of its host) or `projectId` narrow the scan
// to an index.
export async function collectHostPartChildren({
  hostIds,
  projectId,
  baseMapIds,
}) {
  const set = new Set((hostIds ?? []).filter(Boolean));
  if (set.size === 0) return [];
  const maps = [...new Set((baseMapIds ?? []).filter(Boolean))];
  const collection = maps.length
    ? db.annotations.where("baseMapId").anyOf(maps)
    : projectId
      ? db.annotations.where("projectId").equals(projectId)
      : db.annotations.toCollection();
  return collection
    .filter(
      (a) => isLive(a) && set.has(a.autoCreatedFrom) && isHostPartAnnotation(a)
    )
    .toArray();
}

// A host can carry parts: a live flat POLYGON row.
export function isHostPartHostRow(host) {
  return isLive(host) && host.type === "POLYGON" && !host.isMesh3d;
}

// { host, model, children } of one host — `model` in NORMALIZED coordinates
// (db.points), null when the host is gone / not a polygon any more.
export async function loadHostPartsContext(hostId) {
  const host = await db.annotations.get(hostId);
  let model = null;
  if (isHostPartHostRow(host)) {
    const ids = new Set();
    const add = (refs) => (refs ?? []).forEach((r) => r?.id && ids.add(r.id));
    add(host.points);
    add(host.innerPoints);
    (host.cuts ?? []).forEach((cut) => add(cut?.points));
    const rows = await db.points.bulkGet([...ids]);
    const positions = new Map(
      rows.filter(isLive).map((p) => [p.id, { x: p.x, y: p.y }])
    );
    model = buildHostPartsModel(host, positions);
  }
  const children = host
    ? // project-wide, like the watcher: a copy pasted on another base map
      // still carries the tags until the sync detaches it
      await collectHostPartChildren({
        hostIds: [hostId],
        projectId: host.projectId,
      })
    : await collectHostPartChildren({ hostIds: [hostId] });
  return { host: isLive(host) ? host : null, model, children };
}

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

// Template mapping relations of a new child row (same as a drawn annotation).
export function buildMappingRels({ annotationId, projectId, template }) {
  const rels = [];
  for (const entry of template?.mappingCategories ?? []) {
    const mc = parseMappingCategory(entry);
    if (!mc) continue;
    rels.push({
      id: nanoid(),
      annotationId,
      projectId,
      nomenclatureKey: mc.nomenclatureKey,
      categoryKey: mc.categoryKey,
      source: "annotationTemplate",
    });
  }
  return rels;
}

// Drops child rows with their template mapping relations — NEVER their
// points: they are the points of the host. To call inside a transaction on
// db.annotations + db.relAnnotationMappingCategory.
export async function deleteHostPartRowsInTx(ids) {
  if (!ids?.length) return;
  const relIds = (
    await db.relAnnotationMappingCategory
      .where("annotationId")
      .anyOf(ids)
      .toArray()
  )
    .filter(isLive)
    .map((r) => r.id);
  if (relIds.length) await db.relAnnotationMappingCategory.bulkDelete(relIds);
  await db.annotations.bulkDelete(ids);
}
