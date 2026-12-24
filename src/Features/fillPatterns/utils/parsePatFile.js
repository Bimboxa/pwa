import { MAX_IMPORTED_PATTERNS } from "../constants/fillPatternConstants.js";
import sanitizeFillPattern, {
  getFillPatternKey,
} from "./sanitizeFillPattern.js";

// Parses a hatch pattern file (.pat — AutoCAD, BricsCAD, ZWCAD, DraftSight,
// QCAD, LibreCAD…). A file holds one or several patterns:
//
//   *NAME, optional description
//   angle, x-origin, y-origin, delta-x, delta-y [, dash-1, dash-2, …]
//   …
//
// ";" starts a comment. → [{ key, name, description, lines }]
// The numbers are kept as written: read as mm on the sheet (metric files such
// as acadiso.pat). An imperial file (inches) needs fillPatternScale 25.4.
export default function parsePatFile(text) {
  const patterns = [];
  let current = null;

  const flush = () => {
    if (current) {
      const pattern = sanitizeFillPattern(current);
      if (pattern) patterns.push(pattern);
    }
    current = null;
  };

  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.split(";")[0].trim();
    if (!line) continue;

    if (line.startsWith("*")) {
      flush();
      if (patterns.length >= MAX_IMPORTED_PATTERNS) break;
      const [name, ...rest] = line.slice(1).split(",");
      const cleanName = name.trim();
      if (!cleanName) continue;
      current = {
        key: getFillPatternKey(cleanName),
        name: cleanName,
        description: rest.join(",").trim(),
        lines: [],
      };
      continue;
    }

    if (!current) continue;
    const values = line
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value !== "")
      .map(Number);
    if (values.length < 5 || !values.every(Number.isFinite)) continue;
    const [angle, x, y, dx, dy, ...dashes] = values;
    current.lines.push({ angle, x, y, dx, dy, dashes });
  }
  flush();

  // Same name twice in a file: the first one wins.
  const seen = new Set();
  return patterns.filter((pattern) => {
    if (seen.has(pattern.key)) return false;
    seen.add(pattern.key);
    return true;
  });
}
