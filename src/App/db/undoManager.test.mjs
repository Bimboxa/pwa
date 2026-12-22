import assert from "node:assert/strict";
import { test } from "node:test";

import {
  clearUndo,
  forgetAnnotationBatchUndo,
  getUndoStack,
  pushUndo,
  withUndoGroup,
} from "./undoManager.js";

const entry = (key) => ({ table: "points", type: "create", key });

test("writes of an undo group are one undo step", async () => {
  clearUndo();
  await withUndoGroup(async () => {
    pushUndo(entry("a"));
    await withUndoGroup(async () => pushUndo(entry("b")));
    pushUndo(entry("c"));
  });
  const stack = getUndoStack();
  assert.equal(stack.length, 1);
  assert.equal(stack[0].type, "group");
  assert.deepEqual(
    stack[0].entries.map((e) => e.key),
    ["a", "b", "c"]
  );

  // A single write stays a plain entry; an empty group pushes nothing.
  await withUndoGroup(async () => pushUndo(entry("d")));
  await withUndoGroup(async () => {});
  assert.equal(getUndoStack().length, 2);
  assert.equal(getUndoStack()[1].key, "d");

  // The group closes even when its writes throw.
  await assert.rejects(
    withUndoGroup(async () => {
      pushUndo(entry("e"));
      throw new Error("boom");
    })
  );
  pushUndo(entry("f"));
  assert.deepEqual(
    getUndoStack()
      .slice(2)
      .map((e) => e.key),
    ["e", "f"]
  );
});

test("redo of a nested update restores the full new row (real Dexie)", async () => {
  await import("fake-indexeddb/auto");
  const { default: Dexie } = await import("dexie");
  const { registerUndoHooks, undo, redo } = await import("./undoManager.js");

  const db = new Dexie(`undo-redo-${Date.now()}`);
  db.version(1).stores({ meshPaints: "id", annotations: "id" });
  // Audit-like hook registered first, as in db.js.
  ["meshPaints", "annotations"].forEach((table) =>
    db[table].hook("updating", (mods) =>
      mods.updatedAt ? undefined : { updatedAt: new Date().toISOString() }
    )
  );
  registerUndoHooks(db, ["meshPaints", "annotations"]);

  await db.meshPaints.add({
    id: "p",
    geometry: { polygons: [[0]], normal: [0, 0, 1] },
    sync: { syncedAt: "T0", geomHash: "h0" },
  });
  clearUndo();
  await db.meshPaints.update("p", {
    geometry: { polygons: [[1]], normal: [0, 0, 1] },
    sync: { syncedAt: "T1", geomHash: "h0" },
  });

  await undo({ db });
  const undone = await db.meshPaints.get("p");
  assert.deepEqual(undone.geometry.polygons, [[0]]);
  assert.equal(undone.sync.syncedAt, "T0");

  await redo({ db });
  const redone = await db.meshPaints.get("p");
  assert.deepEqual(redone.geometry.polygons, [[1]]);
  assert.equal(redone.sync.syncedAt, "T1");
  assert.deepEqual(
    Object.keys(redone).filter((key) => key.includes(".")),
    []
  );

  // Annotations: an undo re-stamps updatedAt instead of rolling it back.
  await db.annotations.add({ id: "a", height: 2.5, updatedAt: "2000-01-01" });
  clearUndo();
  await db.annotations.update("a", { height: 3 });
  await undo({ db });
  const host = await db.annotations.get("a");
  assert.equal(host.height, 2.5);
  assert.ok(host.updatedAt > "2000-01-01");
});

test("an assistant batch never joins an open undo group", async () => {
  clearUndo();
  await withUndoGroup(async () => {
    pushUndo(entry("a"));
    pushUndo({ type: "annotation_batch", key: "job1" });
    pushUndo(entry("b"));
  });
  const stack = getUndoStack();
  assert.deepEqual(
    stack.map((e) => e.type),
    ["annotation_batch", "group"]
  );

  // forgetAnnotationBatchUndo also strips a batch nested in a group.
  clearUndo();
  pushUndo({
    type: "group",
    entries: [entry("x"), { type: "annotation_batch", key: "job2" }],
  });
  pushUndo({
    type: "group",
    entries: [{ type: "annotation_batch", key: "job2" }],
  });
  forgetAnnotationBatchUndo("job2");
  const left = getUndoStack();
  assert.equal(left.length, 1);
  assert.deepEqual(
    left[0].entries.map((e) => e.key),
    ["x"]
  );
});

test("the writes of one transaction are one undo step (real Dexie)", async () => {
  await import("fake-indexeddb/auto");
  const { default: Dexie } = await import("dexie");
  const { registerUndoHooks, undo, redo, getRedoStack } = await import(
    "./undoManager.js"
  );

  const db = new Dexie(`undo-tx-${Date.now()}`);
  db.version(1).stores({ points: "id", annotations: "id", rels: "id" });
  registerUndoHooks(db, ["points", "annotations"]);
  clearUndo();

  // A drawn annotation: its points and its row, one transaction.
  await db.transaction("rw", [db.points, db.annotations], async () => {
    await db.points.bulkAdd([{ id: "p1" }, { id: "p2" }, { id: "p3" }]);
    await db.annotations.add({ id: "a", points: [{ id: "p1" }] });
  });
  assert.equal(getUndoStack().length, 1);
  assert.equal(getUndoStack()[0].type, "group");
  assert.equal(getUndoStack()[0].entries.length, 4);

  await undo({ db });
  assert.equal(await db.annotations.count(), 0);
  assert.equal(await db.points.count(), 0);
  await redo({ db });
  assert.equal(await db.annotations.count(), 1);
  assert.equal(await db.points.count(), 3);

  // A rolled-back transaction leaves nothing on the stack.
  await assert.rejects(
    db.transaction("rw", [db.points], async () => {
      await db.points.add({ id: "p4" });
      throw new Error("boom");
    })
  );
  assert.equal(getUndoStack().length, 1);

  // A transaction inside an undo group joins it, flat.
  clearUndo();
  await withUndoGroup(async () => {
    await db.transaction("rw", [db.points], async () => {
      await db.points.bulkAdd([{ id: "p5" }, { id: "p6" }]);
    });
    await db.points.add({ id: "p7" });
  });
  assert.equal(getUndoStack().length, 1);
  assert.deepEqual(
    getUndoStack()[0].entries.map((e) => e.key),
    ["p5", "p6", "p7"]
  );

  // Rows of a table without undo hooks, deleted in the same step.
  clearUndo();
  await db.rels.add({ id: "r1", annotationId: "a" });
  await withUndoGroup(async () => {
    await db.annotations.update("a", { label: "x" });
    await db.rels.delete("r1");
    pushUndo({ type: "delete_rows", table: "rels", rows: [{ id: "r1" }] });
  });
  await undo({ db });
  assert.equal(await db.rels.count(), 1);
  assert.equal((await db.annotations.get("a")).label, undefined);
  await redo({ db });
  assert.equal(await db.rels.count(), 0);

  // Held Ctrl+Z: overlapping undos run one after the other and never record
  // their own writes as new steps (the redo stack survives).
  clearUndo();
  await db.points.add({ id: "q1" });
  await db.points.add({ id: "q2" });
  await db.points.add({ id: "q3" });
  await Promise.all([undo({ db }), undo({ db }), undo({ db })]);
  assert.equal(getUndoStack().length, 0);
  assert.equal(getRedoStack().length, 3);
  assert.equal(await db.points.get("q1"), undefined);

  // A step that cannot be applied is rolled back whole and dropped.
  clearUndo();
  await db.points.add({ id: "s1" });
  await db.transaction("rw", [db.points, db.annotations], async () => {
    await db.points.add({ id: "s2" });
    await db.annotations.update("a", { label: "y" });
  });
  const failing = () => {
    throw new Error("guard");
  };
  db.annotations.hook("updating", failing);
  await assert.rejects(undo({ db }));
  db.annotations.hook("updating").unsubscribe(failing);
  assert.ok(await db.points.get("s2"));
  assert.equal(getUndoStack().length, 1);
  await undo({ db });
  assert.equal(await db.points.get("s1"), undefined);
});
