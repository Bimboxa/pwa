import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import { MESH_PAINT_SYNC_STATES } from "Features/meshPaint/constants/meshPaintConstants";
import findMeshPaintMatches from "Features/meshPaint/utils/findMeshPaintMatches";

import {
  getBusinessObjectPartLinkRows,
  getHostFeedsBusinessObject,
} from "./toggleBusinessObjectPartLinkService";
import {
  PART_LINK_MODE,
  planBusinessObjectPartScope,
} from "../utils/businessObjectPartLinks";

const isLive = (row) => row && !row.deletedAt;

/**
 * Commit of one click of the link brush over SEVERAL parts of ONE host (edge
 * scope « arêtes continues » / « toutes les arêtes de l'annotation »): the
 * clicked part decides (planBusinessObjectPartScope) — its link of the armed
 * mode is there: the links of that mode go on every part; else every part is
 * set to the armed mode. One transaction, one undo step.
 *
 * @param {Object} params
 * @param {Array<{partType, hostAnnotationId, baseMapId, geometry, geomHash?}>} params.candidates
 *   the clicked part FIRST; same host, same base map; geometry in the STORED
 *   form (meshPaintFrame).
 * @param {string} params.businessObjectId
 * @param {"INCLUDE"|"EXCLUDE"} params.mode
 * @param {{imageWidth, imageHeight, meterByPx}} params.metrics
 * @returns {Promise<{action: "ADDED"|"REMOVED"|"REPLACED"|null, count, reason?}>}
 */
export default async function toggleBusinessObjectPartLinksScopeService({
  candidates,
  businessObjectId,
  mode,
  metrics,
  projectId,
  scopeId,
}) {
  const refuse = (reason) => ({ action: null, count: 0, reason });

  const list = (candidates ?? []).filter((candidate) => candidate?.geometry);
  const first = list[0];
  if (!first?.hostAnnotationId || !first?.baseMapId)
    return refuse("NO_CANDIDATE");
  if (!metrics) return refuse("NO_METRICS");

  const [businessObject, host] = await Promise.all([
    db.businessObjects.get(businessObjectId),
    db.annotations.get(first.hostAnnotationId),
  ]);
  if (!isLive(businessObject)) return refuse("OBJECT_DELETED");
  if (!isLive(host)) return refuse("HOST_DELETED");

  const linkMode =
    mode === PART_LINK_MODE.EXCLUDE
      ? PART_LINK_MODE.EXCLUDE
      : PART_LINK_MODE.INCLUDE;

  const rows = await getBusinessObjectPartLinkRows({
    businessObjectId,
    baseMapId: first.baseMapId,
    scopeId,
  });
  const hostFeedsObject = await getHostFeedsBusinessObject({
    host,
    businessObject,
  });
  const { action, add, deleteIds, reason } = planBusinessObjectPartScope({
    items: list.map((candidate) => ({
      candidate,
      matches: rows.length
        ? findMeshPaintMatches({ candidate, rows, metrics })
        : [],
    })),
    mode: linkMode,
    hostFeedsObject,
  });
  if (!action) return refuse(reason);

  const now = new Date().toISOString();
  const newRows = add.map(({ candidate }) => ({
    id: nanoid(),
    projectId: projectId ?? host.projectId ?? null,
    scopeId: scopeId ?? null,
    listingId: businessObject.listingId,
    annotationTemplateId: null,
    businessObjectId: businessObject.id,
    linkMode,
    hostAnnotationId: candidate.hostAnnotationId,
    baseMapId: candidate.baseMapId,
    partType: candidate.partType,
    geometry: candidate.geometry,
    paintedAt: now,
    sync: {
      state: MESH_PAINT_SYNC_STATES.OK,
      geomHash: candidate.geomHash ?? null,
      syncedAt: now,
    },
  }));

  await withUndoGroup(() =>
    db.transaction("rw", db.meshPaints, async () => {
      if (deleteIds.length > 0) await db.meshPaints.bulkDelete(deleteIds);
      if (newRows.length > 0) await db.meshPaints.bulkAdd(newRows);
    })
  );

  return { action, count: newRows.length || deleteIds.length };
}
