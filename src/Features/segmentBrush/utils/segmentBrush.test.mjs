import assert from "node:assert/strict";
import { test } from "node:test";

import chainBrushSegments from "./chainBrushSegments.js";
import getLineBrushRange from "./getLineBrushRange.js";

const seg = (a, b) => ({ startPointId: a, endPointId: b });
const refs = (...ids) => ids.map((id) => ({ id }));
const ids = (list) => list.map((ref) => ref.id);

test("chain: a contour gives one closed line", () => {
  const chains = chainBrushSegments([
    seg("a", "b"),
    seg("b", "c"),
    seg("c", "d"),
    seg("d", "a"),
  ]);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].closeLine, true);
  assert.equal(chains[0].refs.length, 4);
});

test("chain: open run, whatever the order and direction", () => {
  const chains = chainBrushSegments([
    seg("c", "b"),
    seg("a", "b"),
    seg("c", "d"),
  ]);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].closeLine, false);
  const order = ids(chains[0].refs).join("");
  assert.ok(order === "abcd" || order === "dcba");
});

test("chain: a junction stops the walks, arcs keep their type", () => {
  const chains = chainBrushSegments(
    [seg("a", "j"), seg("j", "b"), seg("j", "c")],
    new Map([["b", "circle"]])
  );
  assert.equal(chains.length, 3);
  assert.ok(
    chains.some((chain) => chain.refs.some((ref) => ref.type === "circle"))
  );
});

test("range: one segment in the middle of a line", () => {
  const range = getLineBrushRange(
    refs("a", "b", "c", "d"),
    false,
    "c",
    "b",
    "SEGMENT"
  );
  assert.equal(range.whole, false);
  assert.deepEqual(ids(range.refs), ["b", "c"]);
  assert.equal(range.startPointId, "b");
});

test("range: a 2-point line and the wider scopes are the whole line", () => {
  assert.equal(
    getLineBrushRange(refs("a", "b"), false, "a", "b", "SEGMENT").whole,
    true
  );
  const range = getLineBrushRange(
    refs("a", "b", "c"),
    false,
    "a",
    "b",
    "CONTINUOUS"
  );
  assert.equal(range.whole, true);
  assert.equal(range.refs.length, 3);
});

test("range: an arc is taken whole, the closing segment is found", () => {
  const points = [
    { id: "a" },
    { id: "b" },
    { id: "c", type: "circle" },
    { id: "d" },
  ];
  const arc = getLineBrushRange(points, false, "c", "d", "SEGMENT");
  assert.deepEqual(ids(arc.refs), ["b", "c", "d"]);
  const closing = getLineBrushRange(
    refs("a", "b", "c"),
    true,
    "a",
    "c",
    "SEGMENT"
  );
  assert.equal(closing.whole, false);
  assert.deepEqual(ids(closing.refs), ["c", "a"]);
  assert.equal(
    getLineBrushRange(refs("a", "b", "c"), false, "a", "c", "SEGMENT"),
    null
  );
});
