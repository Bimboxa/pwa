import { nanoid } from "@reduxjs/toolkit";

import db from "App/db/db";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import getNextOffsetZoneLabel from "../utils/getNextOffsetZoneLabel";
import { OFFSET_ZONE_COLOR, isOffsetZone } from "../utils/offsetZonePredicates";

// Creates offset zones on a base map from NORMALIZED rings (Prompt IA results,
// see parseOffsetZonesInput): the points go to db.points, the zones to
// db.annotations, in one transaction. The membership of the annotations of
// the base map follows from the table hooks (requestOffsetZoneSync).

const normalizeLabel = (label) =>
  String(label ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

/**
 * @param {Object} args
 * @param {string} args.baseMapId
 * @param {string} args.projectId
 * @param {Array<{label: string|null, offset: number, polygon: Array<{x, y}>,
 *   holes: Array<Array<{x, y}>>}>} args.zones - normalized [0..1]
 * @param {Object} [args.annotationProps] - extra fields of the zone rows
 *   (import batch id…)
 * @param {Function} [args.dispatch]
 * @returns {Promise<{zoneIds: string[]}>}
 */
export default async function createOffsetZonesService({
  baseMapId,
  projectId,
  zones,
  annotationProps = {},
  dispatch,
}) {
  if (!baseMapId || !zones?.length) return { zoneIds: [] };

  const labels = (
    await db.annotations.where("baseMapId").equals(baseMapId).toArray()
  )
    .filter((row) => !row.deletedAt && isOffsetZone(row))
    .map((row) => row.label);

  const pointRows = [];
  const toRefs = (ring) =>
    ring.map((point) => {
      const id = nanoid();
      pointRows.push({
        id,
        x: point.x,
        y: point.y,
        baseMapId,
        projectId,
        listingId: null,
      });
      return { id };
    });

  const zoneRows = zones.map((zone) => {
    const used = new Set(labels.map(normalizeLabel));
    const label =
      zone.label && !used.has(normalizeLabel(zone.label))
        ? zone.label
        : getNextOffsetZoneLabel(labels);
    labels.push(label);
    const holes = zone.holes ?? [];
    return {
      ...annotationProps,
      id: nanoid(),
      type: "POLYGON",
      isOffsetZone: true,
      projectId,
      baseMapId,
      listingId: null,
      label,
      zoneOffset: Number.isFinite(zone.offset) ? zone.offset : 0,
      fillColor: OFFSET_ZONE_COLOR,
      fillOpacity: 0.2,
      strokeColor: OFFSET_ZONE_COLOR,
      points: toRefs(zone.polygon),
      ...(holes.length
        ? {
            cuts: holes.map((hole) => ({ id: nanoid(), points: toRefs(hole) })),
          }
        : {}),
    };
  });

  await db.transaction("rw", db.points, db.annotations, async () => {
    await db.points.bulkAdd(pointRows);
    await db.annotations.bulkAdd(zoneRows);
  });
  dispatch?.(triggerAnnotationsUpdate());

  return { zoneIds: zoneRows.map((row) => row.id) };
}
