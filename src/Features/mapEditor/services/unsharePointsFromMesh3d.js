import db from "App/db/db";
import { nanoid } from "@reduxjs/toolkit";

import { remapPointIds } from "Features/annotations/utils/remapAnnotationRefs";
import remapOpeningAnchorsForHosts from "Features/annotations/services/remapOpeningAnchorsForHosts";

import { POINT_REF_FIELDS } from "./duplicateAndMovePoint";

// Detaches `annotationId` from the vertices it shares with an isMesh3d
// annotation: each shared point gets a FRESH point row at the same position
// and every ref the annotation holds on the original id is rewritten. The
// mesh keeps the original, untouched point (its plan projection is
// geometry-locked). Used when a property of the vertex changes on the 2D
// annotation (e.g. its type): the two vertices no longer describe the same
// thing, so the share is dropped.
//
// Returns the { oldPointId: newPointId } map ({} when nothing was shared).
export default async function unsharePointsFromMesh3d({ annotationId, pointIds }) {
  if (!annotationId || !pointIds?.length) return {};

  const annotation = await db.annotations.get(annotationId);
  if (!annotation || annotation.isMesh3d || !annotation.baseMapId) return {};

  const siblings = await db.annotations
    .where("baseMapId")
    .equals(annotation.baseMapId)
    .toArray();
  const meshPointIds = new Set();
  for (const sibling of siblings) {
    if (!sibling.isMesh3d || sibling.deletedAt || sibling.id === annotationId)
      continue;
    for (const p of sibling.points ?? []) if (p?.id) meshPointIds.add(p.id);
  }

  const sharedIds = [...new Set(pointIds)].filter((id) => meshPointIds.has(id));
  if (!sharedIds.length) return {};

  const rows = await db.points.bulkGet(sharedIds);
  const pointIdMap = {};
  const newRows = [];
  for (const row of rows) {
    if (!row) continue;
    const newId = nanoid();
    pointIdMap[row.id] = newId;
    newRows.push({ ...row, id: newId });
  }
  if (!newRows.length) return {};
  await db.points.bulkAdd(newRows);

  const remapped = { ...annotation };
  remapPointIds(remapped, pointIdMap);
  const updates = {};
  for (const field of POINT_REF_FIELDS) {
    if (annotation[field] !== undefined) updates[field] = remapped[field];
  }
  await db.annotations.update(annotationId, updates);

  // Openings glued on this host anchor on point ids: follow the id swap.
  await remapOpeningAnchorsForHosts({
    hostAnnotationIds: [annotationId],
    pointIdMap,
  });

  return pointIdMap;
}
