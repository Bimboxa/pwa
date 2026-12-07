// Results a plugin attaches to the annotations of its own templates
// (bridge method "annotations.setResults"). Reduced to plain, bounded data:
// they are stored on the annotation and rendered by Krto.
//
//   { results: [{ id, status, label, values: [{ label, value, unit }] }] }
//
// `result: null` in the output means "remove the results of this one".

export const PLUGIN_RESULT_STATUSES = ["ok", "warn", "ko", "pending", "none"];

const MAX_RESULTS = 500;
const MAX_VALUES = 12;

const text = (value, max) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim().slice(0, max) || null
    : null;

function sanitizeValue(raw) {
  const label = text(raw?.label, 60);
  if (!label) return null;
  const value =
    typeof raw.value === "number"
      ? Number.isFinite(raw.value)
        ? raw.value
        : null
      : text(raw.value, 60);
  if (value === null) return null;
  const status = PLUGIN_RESULT_STATUSES.includes(raw.status) ? raw.status : null;
  return { label, value, unit: text(raw.unit, 12), status };
}

export default function sanitizePluginResults(params) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(params?.results) ? params.results : []) {
    if (out.length >= MAX_RESULTS) break;
    const id = typeof raw?.id === "string" ? raw.id : null;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (!PLUGIN_RESULT_STATUSES.includes(raw.status)) {
      out.push({ id, result: null });
      continue;
    }
    out.push({
      id,
      result: {
        status: raw.status,
        label: text(raw.label, 80),
        values: (Array.isArray(raw.values) ? raw.values : [])
          .map(sanitizeValue)
          .filter(Boolean)
          .slice(0, MAX_VALUES),
      },
    });
  }
  return out;
}
