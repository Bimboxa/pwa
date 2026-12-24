// Rewrites, in place and at any depth, the ids a row refers to once every
// row of an import got a new id: links between annotations (nomenclature and
// its items, profile source, host of a part…), point ids kept outside
// `points`, ends of a relation row.
//
// `idByOldId`: Map old id → new id, all tables together (ids are nanoids:
// no collision between tables, nor with an ordinary text).
//
// A value is rewritten when it IS an old id, or an old id behind a short
// prefix ("T:<annotationTemplateId>" / "A:<annotationId>" — row keys of a
// nomenclature). Object keys are left alone.
//
// Pure: node-testable.

const PREFIXED_ID_REGEX = /^([A-Z]:)(.+)$/;

function remapString(value, idByOldId) {
  const direct = idByOldId.get(value);
  if (direct !== undefined) return direct;
  const match = PREFIXED_ID_REGEX.exec(value);
  if (match) {
    const mapped = idByOldId.get(match[2]);
    if (mapped !== undefined) return match[1] + mapped;
  }
  return value;
}

export default function remapIdReferences(
  node,
  idByOldId,
  { skipKeys = [] } = {},
  seen = new WeakSet()
) {
  if (!node || typeof node !== "object") return node;
  if (seen.has(node)) return node;
  seen.add(node);

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const value = node[i];
      if (typeof value === "string") node[i] = remapString(value, idByOldId);
      else remapIdReferences(value, idByOldId, undefined, seen);
    }
    return node;
  }

  for (const [key, value] of Object.entries(node)) {
    // only the keys of the row itself are skipped, not the nested ones
    if (skipKeys.includes(key)) continue;
    if (typeof value === "string") node[key] = remapString(value, idByOldId);
    else remapIdReferences(value, idByOldId, undefined, seen);
  }
  return node;
}
