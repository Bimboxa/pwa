import { VALUE_MAP_NO_VARIANT } from "./sanitizeValueMapDefinition.js";

// The maps of a value-map listing, as sent by whoever computed them (a
// plugin): reduced to bounded typed arrays, checked against the listing's
// definition (fields / variants). Pure (also run by the node tests).
//
//   [{
//     baseMapId,
//     nodes: [x0, y0, x1, y1…] | [[x, y]…] | [{ x, y }…],   // METERS
//     triangles: [a0, b0, c0, a1…] | [[a, b, c]…],           // node indices
//     values: { [fieldKey]: number[] | { [variantKey]: number[] } }
//   }]
//
// Arrays may be typed arrays (they cross postMessage as such).

const MAX_MAPS = 20;
const MAX_NODES = 200000;
const MAX_TRIANGLES = 400000;

const isList = (value) => Array.isArray(value) || ArrayBuffer.isView(value);

function toNodes(raw) {
  if (!isList(raw) || !raw.length) return null;
  const first = raw[0];
  let nodes;
  if (typeof first === "number") {
    if (raw.length % 2) return null;
    nodes = Float32Array.from(raw);
  } else {
    nodes = new Float32Array(raw.length * 2);
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      nodes[2 * i] = Array.isArray(p) ? p[0] : p?.x;
      nodes[2 * i + 1] = Array.isArray(p) ? p[1] : p?.y;
    }
  }
  const count = nodes.length / 2;
  if (count < 3 || count > MAX_NODES) return null;
  for (let i = 0; i < nodes.length; i++)
    if (!Number.isFinite(nodes[i])) return null;
  return nodes;
}

function toTriangles(raw, nodeCount) {
  if (!isList(raw) || !raw.length) return null;
  const flat =
    typeof raw[0] === "number" ? raw : Array.prototype.concat.apply([], raw);
  if (flat.length % 3 || flat.length / 3 > MAX_TRIANGLES) return null;
  const triangles = new Uint32Array(flat.length);
  for (let i = 0; i < flat.length; i++) {
    const index = flat[i];
    if (!Number.isInteger(index) || index < 0 || index >= nodeCount)
      return null;
    triangles[i] = index;
  }
  return triangles;
}

function toValues(raw, nodeCount) {
  if (!isList(raw) || raw.length !== nodeCount) return null;
  const values = Float32Array.from(raw);
  // a hole in the data is drawn transparent, not as a zero
  for (let i = 0; i < values.length; i++)
    if (!Number.isFinite(values[i])) values[i] = NaN;
  return values;
}

export default function sanitizeValueMaps(rawMaps, definition) {
  const fields = definition?.fields ?? [];
  const variantKeys = definition?.variants?.length
    ? definition.variants.map((v) => v.key)
    : [VALUE_MAP_NO_VARIANT];
  const maps = [];
  let skipped = 0;

  for (const raw of Array.isArray(rawMaps) ? rawMaps : []) {
    if (maps.length >= MAX_MAPS) break;
    const baseMapId =
      typeof raw?.baseMapId === "string" && raw.baseMapId.length <= 100
        ? raw.baseMapId
        : null;
    const nodes = baseMapId ? toNodes(raw.nodes) : null;
    const triangles = nodes ? toTriangles(raw.triangles, nodes.length / 2) : null;
    if (!triangles || maps.some((m) => m.baseMapId === baseMapId)) {
      skipped += 1;
      continue;
    }

    const values = {};
    for (const field of fields) {
      const rawField = raw.values?.[field.key];
      if (!rawField) continue;
      const byVariant = {};
      for (const variantKey of variantKeys) {
        // a field without variants may be given as a plain array
        const rawValues = isList(rawField) ? rawField : rawField[variantKey];
        const typed = toValues(rawValues, nodes.length / 2);
        if (typed) byVariant[variantKey] = typed;
      }
      if (Object.keys(byVariant).length) values[field.key] = byVariant;
    }
    if (!Object.keys(values).length) {
      skipped += 1;
      continue;
    }
    maps.push({ baseMapId, nodes, triangles, values });
  }

  return { maps, skipped };
}
