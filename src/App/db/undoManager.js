const UNDO_TABLES = new Set([
  "annotations",
  "points",
  "portfolioBaseMapContainers",
  // Painted mesh parts (Features/meshPaint). Re-sync writes run in a
  // tx.derivedWrite transaction and push no entry.
  "meshPaints",
  // Subtraction relations: « Soustraire définitivement » deletes the baked
  // ones in the same undo step as the host's mesh write, so one Ctrl+Z
  // restores the host AND its live subtraction.
  "relAnnotationSubtractions",
  // Blocks (Features/blocks): « Lier à un bloc » creates the block in the same
  // undo step as the moved members and the instance.
  "blocks",
  // Phases of the annotations (Features/phasing): a click in the phases strip
  // is one undo step, and deleting an annotation restores its phases with it.
  "relsPhaseAnnotation",
  // Reference points (Features/referencePoints): placing, moving, renaming
  // or deleting a landmark is one undo step.
  "referencePoints",
  // Anchor networks (Features/anchorNetworks): a network move is one undo
  // step with the annotation vertices it carries.
  "anchorNetworks",
]);
const MAX_UNDO = 50;

let undoStack = [];
let redoStack = [];
// Depth of the open withoutUndo calls (a counter, not a flag: two overlapping
// calls must not re-enable the recording when the first one ends).
let _skipDepth = 0;
// Entries collected by withUndoGroup (null: no group open).
let _group = null;
// Entries recorded by a Dexie transaction still running, keyed by its root
// transaction: flushed as ONE undo step when it completes, dropped when it
// aborts (a rolled-back write must never reach the stack).
const _txEntries = new WeakMap();

export { UNDO_TABLES };

export function withoutUndo(fn) {
  _skipDepth += 1;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      _skipDepth -= 1;
    });
}

// Runs `fn` as ONE undo step: the writes it makes are undone / redone
// together (a nested group joins the outer one).
export async function withUndoGroup(fn) {
  const endUndoGroup = beginUndoGroup();
  try {
    return await fn();
  } finally {
    endUndoGroup();
  }
}

// Same as withUndoGroup for a long imperative stretch (early returns…):
// returns the function closing the group — call it in a `finally`. A group
// opened inside another one joins it (its closer does nothing).
export function beginUndoGroup() {
  if (_group) return () => {};
  const entries = [];
  _group = entries;
  return () => {
    if (_group !== entries) return;
    _group = null;
    if (entries.length === 1) commitEntry(entries[0]);
    else if (entries.length > 1) commitEntry({ type: "group", entries });
  };
}

function getRootTransaction(tx) {
  let root = tx;
  while (root?.parent) root = root.parent;
  return root;
}

// `tx` (optional): the Dexie transaction the write belongs to. Every write of
// one transaction is one undo step — a drawn annotation and its points are
// undone by a single Ctrl+Z — without any withUndoGroup around it.
export function pushUndo(entry, tx) {
  if (_skipDepth > 0) return;
  const root = getRootTransaction(tx);
  if (
    root &&
    typeof root.on === "function" &&
    entry?.type !== "annotation_batch"
  ) {
    let pending = _txEntries.get(root);
    if (!pending) {
      pending = [];
      _txEntries.set(root, pending);
      root.on("complete", () => {
        _txEntries.delete(root);
        if (pending.length === 1) commitEntry(pending[0]);
        else if (pending.length > 1) {
          commitEntry({ type: "group", entries: pending });
        }
      });
    }
    pending.push(entry);
    return;
  }
  commitEntry(entry);
}

function commitEntry(entry) {
  // An assistant batch lands from its own transaction and has its own chat
  // undo (forgetAnnotationBatchUndo): never fold it into an unrelated group
  // left open by a concurrent user edit.
  if (_group && entry?.type !== "annotation_batch") {
    // Flat: a transaction step joins the group entry by entry.
    if (entry.type === "group") _group.push(...entry.entries);
    else _group.push(entry);
    return;
  }
  undoStack.push(entry);
  if (undoStack.length > MAX_UNDO) {
    undoStack.shift();
  }
  // New action invalidates redo stack
  redoStack = [];
}

// --- DEXIE HOOKS ---

// Deep copy of a stored row (rows are structured-cloneable by definition).
function cloneRow(row) {
  try {
    return structuredClone(row);
  } catch {
    return { ...row };
  }
}

// Applies a Dexie modification set (dotted key paths) to a plain object; an
// undefined value deletes the property (Dexie semantics).
function applyModifications(target, modifications) {
  Object.keys(modifications).forEach((keyPath) => {
    const path = keyPath.split(".");
    let node = target;
    for (let i = 0; i < path.length - 1; i++) {
      if (!node[path[i]] || typeof node[path[i]] !== "object") {
        node[path[i]] = {};
      }
      node = node[path[i]];
    }
    const last = path[path.length - 1];
    if (modifications[keyPath] === undefined) delete node[last];
    else node[last] = modifications[keyPath];
  });
  return target;
}

// Records an undo entry for every create / update of the UNDO_TABLES (deletes
// are recorded by db.js' soft-delete middleware). Writes of an assistant batch
// (own receipt), derived writes (meshPaint re-sync) and `tx.skipUndo` writes
// (a cascade recomputed from another row — e.g. a profile line re-applied
// after its source drawing changed — that stays a REAL, audited edit, but
// must not land on the undo stack: undoing the source change re-derives it)
// are not recorded.
export function registerUndoHooks(db, tableNames = UNDO_TABLES) {
  tableNames.forEach((tableName) => {
    db[tableName].hook("creating", function (primKey, obj, tx) {
      if (
        _skipDepth > 0 ||
        tx?.annotationBatch ||
        tx?.derivedWrite ||
        tx?.skipUndo
      ) {
        return;
      }
      const snapshot = { ...obj };
      this.onsuccess = (key) => {
        pushUndo(
          {
            table: tableName,
            type: "create",
            key,
            before: null,
            after: { ...snapshot, id: key },
          },
          tx
        );
      };
    });

    db[tableName].hook("updating", function (modifications, primKey, obj, tx) {
      if (
        _skipDepth > 0 ||
        tx?.annotationBatch ||
        tx?.derivedWrite ||
        tx?.skipUndo
      ) {
        return;
      }
      const before = { ...obj };
      // `modifications` is a getObjectDiff of the stored row: nested changes
      // arrive as dotted key paths ("geometry.polygons", "sync.syncedAt"),
      // so a shallow `{...obj, ...modifications}` would keep the OLD nested
      // objects and add junk dotted keys. Dexie hands onsuccess the full new
      // value for a put over an existing row (update / modify use it).
      const mods = { ...modifications };
      this.onsuccess = (updated) => {
        pushUndo(
          {
            table: tableName,
            type: "update",
            key: primKey,
            before,
            after:
              updated && typeof updated === "object"
                ? cloneRow(updated)
                : applyModifications(cloneRow(obj), mods),
          },
          tx
        );
      };
    });
  });
}

// --- UNDO / REDO ---

async function restoreBatch(db, entry, direction) {
  const [{ restoreAnnotationBatch }, { default: store }] = await Promise.all([
    import("../../Features/assistantRelay/services/annotationBatchService.js"),
    import("../store"),
  ]);
  const state = store.getState();
  await restoreAnnotationBatch(db, entry.key, direction, {
    projectId: state.projects.selectedProjectId,
    scopeId: state.scopes.selectedScopeId,
  });
}

async function getDb() {
  const { default: db } = await import("./db");
  return db;
}

// Tables whose rows carry the `updatedAt` read by derived-data staleness
// checks (meshPaint « à vérifier »: host / host points updatedAt >
// sync.syncedAt). An undo / redo is a user edit: re-stamp the write time
// instead of rolling it back.
const RESTAMP_ON_RESTORE_TABLES = new Set(["annotations", "points"]);

function getRestoreValue(entry, value) {
  if (!value || !RESTAMP_ON_RESTORE_TABLES.has(entry.table)) return value;
  const { updatedAt, updatedByUserIdMaster, ...rest } = value; // eslint-disable-line no-unused-vars
  return rest;
}

// Tables written by an entry, or null when it cannot run inside one Dexie
// transaction (an assistant batch restores through its own service).
function getEntryTables(entry) {
  if (entry.type === "annotation_batch") return null;
  if (entry.type !== "group") return [entry.table];
  const tables = new Set();
  for (const child of entry.entries) {
    const childTables = getEntryTables(child);
    if (!childTables) return null;
    childTables.forEach((table) => tables.add(table));
  }
  return [...tables];
}

// Applies a whole step atomically: a step that fails half-way (ownership
// guard, read-only scope…) is rolled back instead of leaving a mixed state.
async function applyAtomic(db, entry, apply) {
  const tables = getEntryTables(entry);
  if (!tables || tables.length === 0) return await apply(db, entry);
  return await db.transaction("rw", tables, () => apply(db, entry));
}

async function applyUndo(db, entry) {
  switch (entry.type) {
    case "group":
      // Last write first.
      for (const child of [...entry.entries].reverse()) {
        await applyUndo(db, child);
      }
      break;
    case "delete_rows":
      // Rows soft-deleted together (table without undo hooks) → restore them.
      await db[entry.table].bulkPut(entry.rows);
      break;
    case "annotation_batch":
      await restoreBatch(db, entry, "undo");
      break;
    case "create":
      // Record didn't exist before → hard delete it
      await db[entry.table].delete(entry.key);
      break;
    case "update":
      // Restore the previous snapshot
      await db[entry.table].put(getRestoreValue(entry, entry.before));
      break;
    case "delete":
      // Record was soft-deleted → restore it
      await db[entry.table].put(getRestoreValue(entry, entry.before));
      break;
  }
}

async function applyRedo(db, entry) {
  switch (entry.type) {
    case "group":
      for (const child of entry.entries) await applyRedo(db, child);
      break;
    case "delete_rows":
      // Through the soft-delete middleware again.
      await db[entry.table].bulkDelete(entry.rows.map((row) => row.id));
      break;
    case "annotation_batch":
      await restoreBatch(db, entry, "redo");
      break;
    case "create":
      // Re-create the record
      await db[entry.table].put(getRestoreValue(entry, entry.after));
      break;
    case "update":
      // Re-apply the modification
      await db[entry.table].put(getRestoreValue(entry, entry.after));
      break;
    case "delete":
      // Re-apply the soft delete
      await db[entry.table].put(getRestoreValue(entry, entry.after));
      break;
  }
}

// `options.db` targets another Dexie instance (tests).
// Called after every successful undo / redo with {db, entry, direction}
// ("undo" | "redo"): derived data kept in sync with the restored rows (e.g.
// meshPaint sync stamps, see db.js). Errors are logged, never thrown.
const appliedListeners = new Set();

export function onUndoRedoApplied(listener) {
  appliedListeners.add(listener);
  return () => appliedListeners.delete(listener);
}

async function notifyApplied(db, entry, direction) {
  for (const listener of appliedListeners) {
    try {
      await listener({ db, entry, direction });
    } catch (error) {
      console.warn("[undoManager] undo / redo listener failed", error);
    }
  }
}

// Undo / redo run one at a time, in the order they were asked: a held
// Ctrl+Z (key repeat) must never interleave two restores.
let _queue = Promise.resolve();

function enqueue(task) {
  const run = _queue.then(task);
  _queue = run.catch(() => {});
  return run;
}

// Both resolve with the applied entry, or null when there was nothing to
// undo / redo. A step that cannot be applied is rolled back, dropped from the
// history (it would block every older step forever) and the error is thrown.
export function undo(options) {
  return enqueue(async () => {
    const entry = undoStack.pop();
    if (!entry) return null;

    const db = options?.db ?? (await getDb());

    await withoutUndo(() => applyAtomic(db, entry, applyUndo));

    redoStack.push(entry);
    await withoutUndo(() => notifyApplied(db, entry, "undo"));
    return entry;
  });
}

export function redo(options) {
  return enqueue(async () => {
    const entry = redoStack.pop();
    if (!entry) return null;

    const db = options?.db ?? (await getDb());

    await withoutUndo(() => applyAtomic(db, entry, applyRedo));

    undoStack.push(entry);
    await withoutUndo(() => notifyApplied(db, entry, "redo"));
    return entry;
  });
}

// Chat undo already restored this batch; keep keyboard history navigable.
export function forgetAnnotationBatchUndo(jobId) {
  const isBatch = (entry) =>
    entry.type === "annotation_batch" && entry.key === jobId;
  // Also strip the batch from groups (older entries may have been folded in);
  // a group left empty is dropped.
  const strip = (stack) =>
    stack.flatMap((entry) => {
      if (isBatch(entry)) return [];
      if (entry.type !== "group") return [entry];
      const entries = entry.entries.filter((child) => !isBatch(child));
      if (entries.length === entry.entries.length) return [entry];
      return entries.length ? [{ ...entry, entries }] : [];
    });
  undoStack = strip(undoStack);
  redoStack = strip(redoStack);
}

export function canUndo() {
  return undoStack.length > 0;
}

export function canRedo() {
  return redoStack.length > 0;
}

export function clearUndo() {
  undoStack = [];
  redoStack = [];
}

export function getUndoStack() {
  return [...undoStack];
}

export function getRedoStack() {
  return [...redoStack];
}
