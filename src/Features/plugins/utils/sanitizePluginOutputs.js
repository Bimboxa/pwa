// Annotations a plugin draws in the scope (bridge method
// "annotations.setOutputs"): the outputs of one of its computations — e.g.
// the reinforcement of each calculation zone. Reduced to plain, bounded
// data before anything is stored.
//
//   {
//     group: "renforts",            // the set this call REPLACES
//     annotations: [{
//       key,                        // stable within the group
//       templateKey,                // one of the plugin's templates
//       baseMapId,
//       label,
//       points: [{ x, y }, ...],    // METERS in the base map frame (origin
//                                   // top-left, x right, y down); 1 point
//                                   // for a POINT template
//       layoutLines: [{             // POLYGON + "Calepinage": bars laid out
//         points: [{x, y}, {x, y}], //   ORTHOGONALLY to this line,
//         spacing,                  //   every `spacing` meters
//         label, color,
//       }],
//     }]
//   }
//
// Points may also be given as [x, y] pairs.

const MAX_OUTPUTS = 200;
const MAX_POINTS = 500;
const MAX_LAYOUT_LINES = 8;
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

const text = (value, max) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim().slice(0, max) || null
    : null;

const color = (value) =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;

const round = (v) => Math.round(v * 1e4) / 1e4;

function sanitizePoints(raw, max) {
  const out = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    if (out.length >= max) break;
    const x = Array.isArray(p) ? p[0] : p?.x;
    const y = Array.isArray(p) ? p[1] : p?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({ x: round(x), y: round(y) });
  }
  return out;
}

function sanitizeLayoutLine(raw) {
  const points = sanitizePoints(raw?.points, 20);
  const spacing = Number(raw?.spacing);
  if (points.length < 2 || !Number.isFinite(spacing) || spacing <= 0)
    return null;
  return {
    points,
    spacing: round(spacing),
    label: text(raw.label, 80),
    color: color(raw.color),
  };
}

export default function sanitizePluginOutputs(params) {
  const group =
    typeof params?.group === "string" && KEY_PATTERN.test(params.group)
      ? params.group
      : null;
  const annotations = [];
  const seen = new Set();
  for (const raw of Array.isArray(params?.annotations)
    ? params.annotations
    : []) {
    if (annotations.length >= MAX_OUTPUTS) break;
    const key = text(raw?.key, 80);
    const templateKey = text(raw?.templateKey, 60);
    const baseMapId = text(raw?.baseMapId, 80);
    if (!key || !templateKey || !baseMapId || seen.has(key)) continue;
    const points = sanitizePoints(raw.points, MAX_POINTS);
    if (!points.length) continue;
    seen.add(key);
    annotations.push({
      key,
      templateKey,
      baseMapId,
      label: text(raw.label, 200),
      points,
      layoutLines: (Array.isArray(raw.layoutLines) ? raw.layoutLines : [])
        .slice(0, MAX_LAYOUT_LINES)
        .map(sanitizeLayoutLine)
        .filter(Boolean),
    });
  }
  return { group, annotations };
}
