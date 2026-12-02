import db from "App/db/db";
import store from "App/store";
import { onUndoRedoApplied } from "App/db/undoManager";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import syncOffsetZoneMembershipService from "./syncOffsetZoneMembershipService";

// Keeps `annotation.offsetZoneId` in step with the geometry (see
// syncOffsetZoneMembershipService). Annotations and zones are written from
// many places (drawing commit, vertex drag, move / rotate, paste, copies,
// imports, procedures, undo): the sync is requested from the tables
// themselves rather than from each of them. Fire-and-forget, debounced and
// serialized, per base map. The sync only writes `offsetZoneId`, which is not
// a watched key: no loop.

const DEBOUNCE_MS = 150;

const pendingBaseMapIds = new Set();
// Base maps synced during this session: the ones an undo / redo may have
// changed back (the sync writes no undo entry).
const knownBaseMapIds = new Set();

let timer = null;
let running = false;

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, DEBOUNCE_MS);
}

async function flush() {
  timer = null;
  if (running) {
    // One run at a time: the pending ids are picked up when it ends.
    schedule();
    return;
  }
  if (pendingBaseMapIds.size === 0) return;
  const baseMapIds = [...pendingBaseMapIds];
  pendingBaseMapIds.clear();
  running = true;
  try {
    let updatedCount = 0;
    for (const baseMapId of baseMapIds) {
      const result = await syncOffsetZoneMembershipService({ baseMapId });
      updatedCount += result.updatedCount;
      if (result.zoneCount > 0 || result.updatedCount > 0) {
        knownBaseMapIds.add(baseMapId);
      }
    }
    if (updatedCount > 0) store.dispatch(triggerAnnotationsUpdate());
  } catch (error) {
    console.warn("[offsetZones] membership sync failed", error);
  } finally {
    running = false;
    if (pendingBaseMapIds.size > 0) schedule();
  }
}

/**
 * Asks for a membership sync of the given base maps.
 * @param {Array<string>|Set<string>} baseMapIds
 */
export default function requestOffsetZoneSync(baseMapIds) {
  let added = false;
  for (const id of baseMapIds ?? []) {
    if (!id) continue;
    pendingBaseMapIds.add(id);
    added = true;
  }
  if (added) schedule();
}

// Fields whose change may move an annotation in or out of a zone, or reshape
// a zone.
const GEOMETRY_KEYS = [
  "points",
  "point",
  "cuts",
  "bbox",
  "rotation",
  "targetPoint",
  "labelPoint",
  "baseMapId",
  "deletedAt",
  "isOffsetZone",
];

const touches = (modifications, keys) =>
  Object.keys(modifications ?? {}).some((path) =>
    keys.some((key) => path === key || path.startsWith(`${key}.`))
  );

db.annotations.hook("creating", (primKey, obj) => {
  if (obj?.baseMapId) requestOffsetZoneSync([obj.baseMapId]);
});

db.annotations.hook("updating", (modifications, primKey, obj, tx) => {
  if (tx?.derivedWrite) return;
  if (!touches(modifications, GEOMETRY_KEYS)) return;
  requestOffsetZoneSync([obj?.baseMapId, modifications?.baseMapId]);
});

db.points.hook("updating", (modifications, primKey, obj) => {
  if (!touches(modifications, ["x", "y", "deletedAt"])) return;
  requestOffsetZoneSync([obj?.baseMapId]);
});

onUndoRedoApplied(() => {
  if (knownBaseMapIds.size > 0) requestOffsetZoneSync(knownBaseMapIds);
});
