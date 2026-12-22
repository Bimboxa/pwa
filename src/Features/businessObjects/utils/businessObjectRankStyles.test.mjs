import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_RANK_STYLES,
  getRankRowStyle,
  normalizeRankStyles,
  setRankStyle,
} from "./businessObjectRankStyles.js";

test("no rank styles: default display", () => {
  assert.equal(normalizeRankStyles(undefined), null);
  assert.equal(normalizeRankStyles([]), null);
  assert.equal(getRankRowStyle(null, 1), null);
});

test("row style per rank, deeper ranks take the last one", () => {
  assert.deepEqual(getRankRowStyle(DEFAULT_RANK_STYLES, 1), {
    bold: true,
    bgcolor: "grey.200",
    color: "text.primary",
  });
  assert.deepEqual(getRankRowStyle(DEFAULT_RANK_STYLES, 3), {
    bold: false,
    bgcolor: "background.paper",
    color: "text.secondary",
  });
  assert.deepEqual(
    getRankRowStyle(DEFAULT_RANK_STYLES, 5),
    getRankRowStyle(DEFAULT_RANK_STYLES, 3)
  );
});

test("unknown tones and missing ranks fall back to the plain style", () => {
  assert.deepEqual(normalizeRankStyles([{ bold: 1, bgTone: "PINK" }]), [
    { bold: true, bgTone: "WHITE", textTone: "BLACK" },
    { bold: false, bgTone: "WHITE", textTone: "BLACK" },
    { bold: false, bgTone: "WHITE", textTone: "BLACK" },
  ]);
});

test("setRankStyle patches one rank, starting from the proposed style", () => {
  const styles = setRankStyle(null, 2, { bold: true });
  assert.deepEqual(styles[0], DEFAULT_RANK_STYLES[0]);
  assert.deepEqual(styles[1], { ...DEFAULT_RANK_STYLES[1], bold: true });
});
