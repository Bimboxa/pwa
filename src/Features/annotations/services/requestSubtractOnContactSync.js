import db from "App/db/db";
import store from "App/store";
import { onUndoRedoApplied } from "App/db/undoManager";

import { setToaster } from "Features/layout/layoutSlice";

import syncSubtractOnContactService from "./syncSubtractOnContactService";

// Edits arrive in bursts (a paste writes N rows, a drag commits then
// re-syncs its links): wait for the burst to settle before the 3D test.
const DEBOUNCE_MS = 150;

const pendingIds = new Set();
// Blocks whose instances must be re-tested (a member left the block or was
// deleted: it is no longer there to stand for them).
const pendingBlockIds = new Set();
// The « soustraire au contact » annotations synced during this session: the
// ones an undo / redo may have moved back (the sync writes no undo entry).
const knownCutterIds = new Set();

let timer = null;
let running = false;
let undoListenerRegistered = false;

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
  if (pendingIds.size === 0 && pendingBlockIds.size === 0) return;
  const annotationIds = [...pendingIds];
  const blockIds = [...pendingBlockIds];
  pendingIds.clear();
  pendingBlockIds.clear();
  running = true;
  try {
    const { addedCount, cutterIds } = await syncSubtractOnContactService({
      annotationIds,
      blockIds,
    });
    cutterIds.forEach((id) => knownCutterIds.add(id));
    if (addedCount > 0) {
      store.dispatch(
        setToaster({
          message:
            addedCount === 1
              ? "Soustraite au contact d'1 annotation"
              : `Soustraite au contact de ${addedCount} annotations`,
          severity: "info",
        })
      );
    }
  } catch (error) {
    console.warn("[subtractOnContact] sync failed", error);
  } finally {
    running = false;
    if (pendingIds.size > 0 || pendingBlockIds.size > 0) schedule();
  }
}

function registerUndoListener() {
  if (undoListenerRegistered) return;
  undoListenerRegistered = true;
  onUndoRedoApplied(() => {
    if (knownCutterIds.size === 0) return;
    knownCutterIds.forEach((id) => pendingIds.add(id));
    schedule();
  });
}

/**
 * Asks for a « soustraire au contact » sync of the given annotations (just
 * created, pasted, moved or reshaped). Fire-and-forget, debounced and
 * serialized. An annotation that carries the option is re-tested against
 * every host; one that does not is an edited host, re-tested against the
 * cutters of its project (a no-op when the project holds none). See
 * syncSubtractOnContactService.
 *
 * @param {Array<string>|Set<string>} annotationIds
 */
export default function requestSubtractOnContactSync(annotationIds) {
  let added = false;
  for (const id of annotationIds ?? []) {
    if (!id) continue;
    pendingIds.add(id);
    added = true;
  }
  if (!added) return;
  registerUndoListener();
  schedule();
}

// -- Block instances (Features/blocks) --
// An instance carves with the members of its block that carry the option
// (see syncSubtractOnContactService). It is written from many places (2D
// drag, toolbar, 3D placement / move / rotate, copies, procedures, undo):
// the sync is requested from the table itself rather than from each of them.
// The sync only writes db.relAnnotationSubtractions: no loop.

const INSTANCE_POSE_KEYS = [
  "bbox",
  "rotation",
  "offsetZ",
  "baseMapId",
  "instanceOfBlockId",
  "deletedAt",
];

const MEMBER_SOLID_KEYS = [
  "height",
  "offsetZ",
  "strokeWidth",
  "strokeWidthUnit",
  "shape3D",
  "points",
  "cuts",
  "subtractOnContact",
  "annotationTemplateId",
];

// The fields of an annotation row that change its solid (its points live in
// db.points: their moves are synced by the edit tools).
const ANNOTATION_SOLID_KEYS = [
  ...MEMBER_SOLID_KEYS,
  "type",
  "closeLine",
  "strokeOffset",
  "baseMapId",
];

const touches = (modifications, keys) =>
  Object.keys(modifications ?? {}).some((path) =>
    keys.some((key) => path === key || path.startsWith(`${key}.`))
  );

function requestBlockInstancesSync(blockId) {
  if (!blockId) return;
  pendingBlockIds.add(blockId);
  registerUndoListener();
  schedule();
}

db.annotations.hook("creating", (primKey, obj) => {
  if (obj?.type === "BLOCK_INSTANCE")
    requestSubtractOnContactSync([obj.id ?? primKey]);
});

db.annotations.hook("updating", (modifications, primKey, obj) => {
  if (obj?.type === "BLOCK_INSTANCE") {
    if (touches(modifications, INSTANCE_POSE_KEYS))
      requestSubtractOnContactSync([primKey]);
    return;
  }
  if (!obj?.blockId) {
    // A solid edited from its own fields (height, offsetZ, thickness…),
    // cutter or host: its contacts are re-tested.
    if (touches(modifications, ANNOTATION_SOLID_KEYS))
      requestSubtractOnContactSync([primKey]);
    return;
  }
  // A member deleted or taken out of its block...
  if (touches(modifications, ["blockId", "deletedAt"]))
    requestBlockInstancesSync(obj.blockId);
  // ...or whose solid changed from its own fields (its points are synced by
  // the edit tools): the instances of its block follow.
  else if (touches(modifications, MEMBER_SOLID_KEYS))
    requestSubtractOnContactSync([primKey]);
});
