// The phasing a plugin declares for what it drew (bridge method
// "phasing.set"): the ordered phases of one PHASING listing and, for each of
// the plugin's outputs, the phases it is present in. Reduced to plain,
// bounded data before anything is stored.
//
//   {
//     key: "montage",               // the plugin's phasing (one listing)
//     label: "Plan de montage",     // name of the listing
//     phases: [{ key, label }],     // in order
//     annotations: [{
//       group, key,                 // an output of annotations.setOutputs
//       phases: ["p2", "p3"],       // the phases it is present in, OR
//       from: "p2", to: "p4",       // a period (to: optional = up to the end)
//     }]
//   }
//
// Pure: node-testable.

const MAX_PHASES = 100;
const MAX_ANNOTATIONS = 2000;
const KEY_PATTERN = /^[A-Za-z0-9_:-]{1,40}$/;

const key = (value) =>
  typeof value === "string" && KEY_PATTERN.test(value) ? value : null;

const text = (value, max) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim().slice(0, max) || null
    : null;

export default function sanitizePluginPhasing(params) {
  const phases = [];
  const indexByKey = new Map();
  for (const raw of Array.isArray(params?.phases) ? params.phases : []) {
    if (phases.length >= MAX_PHASES) break;
    const phaseKey = key(raw?.key);
    const label = text(raw?.label, 120);
    if (!phaseKey || !label || indexByKey.has(phaseKey)) continue;
    indexByKey.set(phaseKey, phases.length);
    phases.push({ key: phaseKey, label });
  }

  const annotations = [];
  const seen = new Set();
  for (const raw of Array.isArray(params?.annotations)
    ? params.annotations
    : []) {
    if (annotations.length >= MAX_ANNOTATIONS) break;
    const group = key(raw?.group);
    const outputKey = text(raw?.key, 80);
    if (!group || !outputKey) continue;
    const id = `${group}|${outputKey}`;
    if (seen.has(id)) continue;

    let indexes;
    if (Array.isArray(raw.phases)) {
      indexes = raw.phases
        .map((phaseKey) => indexByKey.get(phaseKey))
        .filter((index) => index !== undefined);
    } else {
      const from = indexByKey.get(raw.from);
      const to = raw.to == null ? phases.length - 1 : indexByKey.get(raw.to);
      indexes = [];
      if (from !== undefined && to !== undefined)
        for (let index = from; index <= to; index++) indexes.push(index);
    }
    indexes = [...new Set(indexes)].sort((a, b) => a - b);
    // an annotation is always in at least one phase
    if (!indexes.length) continue;
    seen.add(id);
    annotations.push({ group, key: outputKey, indexes });
  }

  return {
    key: key(params?.key),
    label: text(params?.label, 80),
    phases,
    annotations,
  };
}
