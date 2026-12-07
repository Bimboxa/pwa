import computePolygonZones, { getZoneKey } from "./computePolygonZones.js";
import getPolygonSegments, { getSegmentKey } from "./getPolygonSegments.js";
import { getModelPointsById } from "./buildHostPartsModel.js";
import {
  buildSegmentFields,
  buildZoneFields,
  getCutsKey,
  getRefsKey,
} from "./buildHostPartFields.js";
import {
  getBboxDiagonal,
  pointInRing,
  pointInZone,
  projectOnSegment,
} from "./hostPartGeometry.js";

import { HOST_PART_KIND_ZONE } from "../constants/hostPartConstants.js";

const toPoint = (pair) => ({ x: pair?.[0], y: pair?.[1] });
const sameJson = (a, b) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// What the annotations painted on the parts of ONE host (« children », see
// constants/hostPartConstants.js) need to follow it.
//
//   model: buildHostPartsModel(host row, positions) in NORMALIZED
//     coordinates — null when the host is gone or no longer a polygon;
//   children: the live rows tagged with this host.
//
// A child finds its part again:
//   1. by ids — the zone with the same set of vertex ids, the segment with
//      the same two ends: nothing moved in the topology (a vertex drag, a
//      hole added inside the zone). Only its refs / snapshot are refreshed;
//   2. else by its SNAPSHOT (the coordinates of the part when it was last
//      synced — a topology edit does not move the points): every zone whose
//      seed lies in the old ring, or holding the old seed; every segment
//      lying on the old one. Several parts = the part was SPLIT (a new inner
//      line across the zone, a vertex inserted on the segment): the child
//      takes the first one, a copy is created for each other;
//   3. no part left: the child is deleted.
// Two children of the same template ending on the same part (the line that
// separated them was removed): one is kept.
//
// A COPY of a child (duplicate, paste, split...) carries the tags of its
// source but points of its own: its refs are neither those of its `hostPart`
// nor points of the host. It is DETACHED — it becomes a plain annotation.
//
// Returns { updates: [{ id, changes }], creates: [{ fromId, fields }],
//   deleteIds: [id], detachIds: [id] } — `fields` / `changes` = points,
//   cuts?, hostPart.
export default function planHostPartsSync({ model, children }) {
  const updates = [];
  const creates = [];
  const deleteIds = [];
  const detachIds = [];
  const all = (children ?? []).filter((child) => child?.hostPart);
  if (!all.length) return { updates, creates, deleteIds, detachIds };

  const hostPointIds = getModelPointsById(model);
  const rows = [];
  for (const child of all) {
    if (isCopy(child, hostPointIds)) detachIds.push(child.id);
    else rows.push(child);
  }
  if (!model) {
    return {
      updates,
      creates,
      deleteIds: rows.map((child) => child.id),
      detachIds,
    };
  }

  const zones = computePolygonZones(model).filter((zone) => zone.valid);
  const zoneByKey = new Map(zones.map((zone) => [zone.key, zone]));
  const segments = getPolygonSegments(model);
  const segmentByKey = new Map(segments.map((s) => [s.key, s]));
  const tolerance = getBboxDiagonal(model.contour) * 1e-4;

  // part key + template → the child standing on it
  const claimed = new Set();
  const claim = (partKey, child) => {
    const key = `${partKey}#${child.annotationTemplateId ?? ""}`;
    if (claimed.has(key)) return false;
    claimed.add(key);
    return true;
  };
  const diff = (child, fields) => {
    const changes = {};
    if (getRefsKey(child.points) !== getRefsKey(fields.points))
      changes.points = fields.points;
    if (fields.cuts && getCutsKey(child.cuts) !== getCutsKey(fields.cuts))
      changes.cuts = fields.cuts;
    if (!sameJson(child.hostPart, fields.hostPart))
      changes.hostPart = fields.hostPart;
    if (Object.keys(changes).length) updates.push({ id: child.id, changes });
  };
  const isZone = (child) => child.hostPart.kind === HOST_PART_KIND_ZONE;
  const zoneFieldsOf = (zone) => ({
    key: `Z:${zone.key}`,
    fields: buildZoneFields(zone),
  });
  const segmentFieldsOf = (segment, child) => {
    const reversed =
      child.hostPart.startPointId === segment.endPointId ||
      child.hostPart.endPointId === segment.startPointId;
    return {
      key: `S:${segment.key}`,
      fields: buildSegmentFields(segment, reversed),
    };
  };

  // --- 1. by ids

  const pending = [];
  for (const child of rows) {
    const part = child.hostPart;
    const found = isZone(child)
      ? zoneByKey.get(getZoneKey(part.vertexIds))
      : segmentByKey.get(getSegmentKey(part.startPointId, part.endPointId));
    if (!found) {
      pending.push(child);
      continue;
    }
    const { key, fields } = isZone(child)
      ? zoneFieldsOf(found)
      : segmentFieldsOf(found, child);
    if (claim(key, child)) diff(child, fields);
    else deleteIds.push(child.id);
  }

  // --- 2. by snapshot

  for (const child of pending) {
    const part = child.hostPart;
    let targets = [];
    if (isZone(child)) {
      const oldRing = (part.ring ?? []).map(toPoint);
      const oldSeed = toPoint(part.seed);
      targets = zones
        .filter(
          (zone) =>
            (oldRing.length >= 3 && pointInRing(zone.seed, oldRing)) ||
            (Number.isFinite(oldSeed.x) && pointInZone(oldSeed, zone))
        )
        .map(zoneFieldsOf);
    } else {
      const a = toPoint(part.a);
      const b = toPoint(part.b);
      if (Number.isFinite(a.x) && Number.isFinite(b.x)) {
        targets = segments
          .map((segment) => ({
            segment,
            start: projectOnSegment(segment.a, a, b),
            end: projectOnSegment(segment.b, a, b),
          }))
          .filter(
            ({ start, end }) =>
              start.distance <= tolerance &&
              end.distance <= tolerance &&
              Math.abs(start.t - end.t) > 1e-9
          )
          .sort(
            (s1, s2) =>
              Math.min(s1.start.t, s1.end.t) - Math.min(s2.start.t, s2.end.t)
          )
          .map(({ segment, start, end }) => ({
            key: `S:${segment.key}`,
            // same direction as the old segment
            fields: buildSegmentFields(segment, start.t > end.t),
          }));
      }
    }

    let kept = false;
    for (const { key, fields } of targets) {
      if (!claim(key, child)) continue;
      if (!kept) {
        kept = true;
        diff(child, fields);
      } else {
        creates.push({ fromId: child.id, fields });
      }
    }
    if (!kept) deleteIds.push(child.id);
  }

  return { updates, creates, deleteIds, detachIds };
}

// A child whose point refs are no longer those its `hostPart` was written
// with, none of them being a point of the host: a copy with its own points.
function isCopy(child, hostPointIds) {
  const part = child.hostPart;
  const expected =
    part.kind === HOST_PART_KIND_ZONE
      ? (part.vertexIds ?? [])
      : [part.startPointId, part.endPointId];
  const ids = (child.points ?? []).map((ref) => ref?.id);
  if (!ids.length) return false;
  const same =
    ids.length === expected.length && ids.every((id, i) => id === expected[i]);
  if (same) return false;
  return !ids.some((id) => hostPointIds.has(id));
}

export function isEmptyHostPartsPlan(plan) {
  return (
    !plan ||
    (!plan.updates.length &&
      !plan.creates.length &&
      !plan.deleteIds.length &&
      !plan.detachIds.length)
  );
}
