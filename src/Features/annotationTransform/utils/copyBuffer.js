// Typed buffer of the « Déplacer » / « Tourner » tools (2D and 3D) while an
// annotation is carried: `<value>[*<total>]`. The count typed after the `*`
// is the TOTAL number of annotations at the end, the original included:
// `*N` writes N - 1 copies (`*1` is a plain move / turn).
//   Déplacer — value = distance (metres):
//   "1.3"    → the move is constrained to 1.30 m along the current direction
//              (cursor / Shift axis), the mouse only picks the direction
//   "*3"     → « copie multiple »: the original stays in place, 2 copies
//              land along the move vector, copy i at i × the vector — 3
//              annotations in all
//   "1.3*3"  → 3 annotations in all with a 1.30 m pitch
//   Tourner — value = angle (user degrees, signed):
//   "45"     → the rotation is locked at 45°
//   "*3"     → 2 copies turned by i × the current angle around the pivot
//   "45*3"   → the original + copies at 45° and 90°
//   Tourner only — `<angle>/<total>`, « répartition »: the angle (typed or
//   mouse-driven) is the TOTAL sweep, shared between the annotations:
//   "90/4"   → 4 annotations in all at 0 / 30 / 60 / 90° (both ends filled)
//   "360/4"  → 4 annotations in all at 0 / 90 / 180 / 270° (full turn: no
//              copy on the far end, it would duplicate the original)
// Backspace erases one character; an empty buffer is a plain move / turn.
//
// Plain ESM (no path aliases) so the node tests can load it.

export const MAX_COPIES = 99;

const DIGIT_RE = /^[0-9]$/;

// `<value>[*<total> | /<total>]` → { valuePart, countPart, operator }
// (countPart / operator null without a `*` or a `/`).
function splitBuffer(buffer) {
  const current = buffer ?? "";
  const index = current.search(/[*/]/);
  return index < 0
    ? { valuePart: current, countPart: null, operator: null }
    : {
        valuePart: current.slice(0, index),
        countPart: current.slice(index + 1),
        operator: current[index],
      };
}

// Next buffer after `key`, or the same buffer when the key is not accepted:
// digits / decimal separator feed the value until a `*`, `*` opens the copy
// count (typing it again restarts the count), digits then feed it.
// options.signed: a `-` is accepted as the FIRST character of the value.
// options.divide: `/` opens the count too (« répartition », see
// getRotateCopyStepRatio); typing the other operator switches mode and
// restarts the count.
function appendToTypedBuffer(
  buffer,
  key,
  { signed = false, divide = false } = {}
) {
  const current = buffer ?? "";
  const { valuePart, countPart, operator } = splitBuffer(current);
  if (key === "*") return `${valuePart}*`;
  if (key === "/") return divide ? `${valuePart}/` : current;
  if (countPart !== null) {
    if (!DIGIT_RE.test(key)) return current;
    const next = countPart + key;
    if (Number(next) > MAX_COPIES) return current;
    return `${valuePart}${operator}${next}`;
  }
  if (key === "-") {
    return signed && valuePart === "" ? "-" : current;
  }
  if (key === "." || key === ",") {
    if (valuePart.includes(".")) return current;
    const digits = valuePart === "" || valuePart === "-";
    return `${digits ? `${valuePart}0` : valuePart}.`;
  }
  if (!DIGIT_RE.test(key)) return current;
  return valuePart + key;
}

// « Déplacer »: `<distance>[*<copies>]`, distance ≥ 0.
export function appendToMoveBuffer(buffer, key) {
  return appendToTypedBuffer(buffer, key);
}

// « Tourner »: `<angle>[*<total> | /<total>]`, the angle may be negative.
export function appendToRotateBuffer(buffer, key) {
  return appendToTypedBuffer(buffer, key, { signed: true, divide: true });
}

// True when the count is typed behind a `/` (« répartition » of the angle).
export function parseCopyDivide(buffer) {
  return splitBuffer(buffer).operator === "/";
}

// « Tourner » with copies: ratio between the angle of the 1st copy (copy i
// sits at i × that step) and the current angle (typed or mouse-driven, user
// or pixel degrees — only its magnitude matters).
//   `*N` → 1: the angle is the step
//   `/N` → the angle is the total sweep shared between the N annotations:
//          1 / (N - 1), both ends filled — or 1 / N on a full turn (a
//          multiple of 360°), where the far end is the original itself
export function getRotateCopyStepRatio(buffer, angleDeg) {
  if (!parseCopyDivide(buffer)) return 1;
  const copies = parseCopyCount(buffer);
  if (copies < 1) return 1;
  const turns = Math.abs(angleDeg) / 360;
  const fullTurn = turns > 0.5 && Math.abs(turns - Math.round(turns)) < 1e-6;
  return fullTurn ? 1 / (copies + 1) : 1 / copies;
}

// Number of copies the buffer asks for: the typed total minus the original
// (`*3` → 2), 0 when none / "*" / "*0" / "*1".
export function parseCopyCount(buffer) {
  const { countPart } = splitBuffer(buffer);
  if (countPart === null) return 0;
  const n = Number(countPart);
  if (!Number.isInteger(n) || n < 2) return 0;
  return Math.min(n, MAX_COPIES) - 1;
}

// Typed distance (metres, > 0), or null when none is typed yet.
export function parseMoveLength(buffer) {
  const { valuePart } = splitBuffer(buffer);
  if (!valuePart) return null;
  const value = Number(valuePart);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// Typed angle (user degrees, signed, 0 allowed), or null when the value
// part is empty / not parsable ("-", "1.").
export function parseTypedAngleDeg(buffer) {
  const { valuePart } = splitBuffer(buffer);
  if (!valuePart) return null;
  const value = Number(valuePart.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

// Chip labels: the typed distance / count, "—" while nothing is typed.
export function formatMoveLengthBuffer(buffer) {
  const { valuePart } = splitBuffer(buffer);
  return valuePart ? valuePart : "—";
}

export function formatCopyCountBuffer(buffer) {
  const { countPart } = splitBuffer(buffer);
  return countPart ? countPart : "—";
}

// Value part of the buffer as typed ("" when empty) — the helper's numeric
// field shows it without the `*N` tail.
export function formatAngleValueBuffer(buffer) {
  return splitBuffer(buffer).valuePart;
}

// Raw parts for the helper's fields: the value as typed and the copy count
// digits ("" when none).
export function getBufferValuePart(buffer) {
  return splitBuffer(buffer).valuePart;
}

export function getBufferCountPart(buffer) {
  return splitBuffer(buffer).countPart ?? "";
}

// Buffer rebuilt from a copy-count text (the helper's field, digits only)
// and the value already typed in `buffer`: an empty text drops the `*N`
// tail, digits beyond MAX_COPIES are refused (the previous count stays).
// The operator already typed (`*` or `/`) is kept, `*` by default.
export function withCopyCountText(countText, buffer) {
  const { valuePart, countPart, operator } = splitBuffer(buffer);
  const op = operator ?? "*";
  const digits = (countText ?? "").replace(/[^0-9]/g, "");
  if (digits === "") return valuePart;
  if (Number(digits) > MAX_COPIES) {
    return countPart === null ? valuePart : `${valuePart}${op}${countPart}`;
  }
  return `${valuePart}${op}${digits}`;
}

// Buffer rebuilt from a value text (the helper's field) and the `*N` tail
// already typed in `buffer`, so editing the field keeps the copies.
export function withCopyCountPart(valueText, buffer) {
  const { countPart, operator } = splitBuffer(buffer);
  const value = (valueText ?? "").replace(/[*/]/g, "");
  return countPart === null ? value : `${value}${operator}${countPart}`;
}

// « Copier » (C): the buffer with a total of 2 (one copy) when it asks for
// none ("", "*", "*1", "1.3" → "*2", "1.3*2"); a buffer that already asks for
// copies is kept as is (the typed distance always is).
export function withDefaultCopyCount(buffer) {
  const current = buffer ?? "";
  return parseCopyCount(current) > 0
    ? current
    : withCopyCountText("2", current);
}

// Rescales a move delta ({x, y} or {x, y, z}) to the typed length (same
// unit as the delta); unchanged without a length or on a degenerate delta.
export function scaleDeltaToLength(delta, length) {
  if (!delta || !(length > 0)) return delta;
  const z = delta.z ?? 0;
  const norm = Math.sqrt(delta.x * delta.x + delta.y * delta.y + z * z);
  if (norm < 1e-9) return delta;
  const k = length / norm;
  return delta.z === undefined
    ? { x: delta.x * k, y: delta.y * k }
    : { x: delta.x * k, y: delta.y * k, z: z * k };
}

// « Recommencer à chaque clic » marker of the badges.
export const REPEAT_BADGE_MARK = "↻";

// Badge text that follows the cursor: "1.300 m", "1.300 m ×3" — `count` is
// the number of copies, the badge shows the typed total (copies + the
// original). `axis` (3D Shift lock) prefixes it, `repeat` (« Recommencer à
// chaque clic ») appends the ↻ mark.
export function formatMoveBadge({ lengthM, count, axis, repeat = false }) {
  const parts = [];
  if (axis) parts.push(axis);
  if (Number.isFinite(lengthM)) parts.push(`${lengthM.toFixed(3)} m`);
  if (count > 0) parts.push(`×${count + 1}`);
  if (repeat) parts.push(REPEAT_BADGE_MARK);
  return parts.join(" ");
}

// Angle label of the « Tourner » tools: "45°", "45° ×3" (×total, like
// formatMoveBadge; the 2D MOVE badge
// reuses it for a typed distance, with the same `repeat` mark).
// `divide` (« répartition », `/N`): the angle is the total sweep, "360° ÷4".
export function formatRotateBadge({
  angleLabel,
  count,
  repeat = false,
  divide = false,
}) {
  const parts = [];
  if (angleLabel) parts.push(angleLabel);
  if (count > 0) parts.push(`${divide ? "÷" : "×"}${count + 1}`);
  if (repeat) parts.push(REPEAT_BADGE_MARK);
  return parts.join(" ");
}
