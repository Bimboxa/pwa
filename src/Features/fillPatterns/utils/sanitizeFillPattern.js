import {
  MAX_PATTERN_DASHES,
  MAX_PATTERN_LINES,
} from "../constants/fillPatternConstants.js";

// Pattern name → DXF-safe key (also the HATCH pattern name): upper case,
// letters / digits / "_" / "-", 31 characters at most.
export function getFillPatternKey(name) {
  const key = String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 31);
  return key || "MOTIF";
}

function sanitizeLine(line) {
  if (!line || typeof line !== "object") return null;
  const angle = Number(line.angle);
  const x = Number(line.x);
  const y = Number(line.y);
  let dx = Number(line.dx);
  let dy = Number(line.dy);
  if (![angle, x, y, dx, dy].every(Number.isFinite)) return null;
  // Lines stacked on themselves: nothing to draw.
  if (Math.abs(dy) < 1e-6) return null;
  // (dx, dy) and (−dx, −dy) describe the same family.
  if (dy < 0) {
    dx = -dx;
    dy = -dy;
  }
  const dashes = (Array.isArray(line.dashes) ? line.dashes : [])
    .map(Number)
    .filter(Number.isFinite)
    .slice(0, MAX_PATTERN_DASHES);
  return { angle, x, y, dx, dy, dashes };
}

// The only door through which a pattern coming from outside (file, JSON
// import, template library) enters the app: plain numbers, bounded sizes.
// Returns null when nothing drawable is left.
export default function sanitizeFillPattern(pattern) {
  if (!pattern || typeof pattern !== "object") return null;
  const lines = (Array.isArray(pattern.lines) ? pattern.lines : [])
    .slice(0, MAX_PATTERN_LINES)
    .map(sanitizeLine)
    .filter(Boolean);
  if (!lines.length) return null;
  const name = String(pattern.name ?? pattern.key ?? "Motif").slice(0, 80);
  const result = { key: getFillPatternKey(pattern.key ?? name), name, lines };
  if (pattern.description) {
    result.description = String(pattern.description).slice(0, 200);
  }
  const tile = sanitizeTile(pattern.tile);
  if (tile) result.tile = tile;
  return result;
}

function sanitizeTile(tile) {
  const size = Number(tile?.size);
  if (!(size > 0)) return null;
  const tuples = (list, length) =>
    (Array.isArray(list) ? list : [])
      .slice(0, MAX_PATTERN_LINES * 4)
      .filter(
        (tuple) =>
          Array.isArray(tuple) &&
          tuple.length === length &&
          tuple.every(Number.isFinite)
      );
  return {
    size,
    segments: tuples(tile.segments, 4),
    dots: tuples(tile.dots, 2),
  };
}
