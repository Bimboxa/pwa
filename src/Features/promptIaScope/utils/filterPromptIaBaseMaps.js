// Import options of an answer that creates its base maps.
//
// Pure: no import, so it runs under `node --test`.

/**
 * Base maps of the parsed output no annotation of the scope is drawn on. The
 * base map the others are placed against (`site.reference`) is never one of
 * them: dropping it would lose every placement.
 *
 * @param {{baseMaps?: Object[], site?: Object}} data - parsed output
 * @param {{listings?: Array<{annotations?: Object[]}>}} scope - the scope
 *   imported
 * @returns {Object[]}
 */
export function getBaseMapsWithoutAnnotations(data, scope) {
  const used = new Set(
    (scope?.listings ?? []).flatMap((listing) =>
      (listing.annotations ?? []).map((annotation) => annotation.baseMapId)
    )
  );
  const reference = data?.site?.reference;
  if (reference?.type === "BASE_MAP") used.add(reference.baseMapId);
  return (data?.baseMaps ?? []).filter((baseMap) => !used.has(baseMap.id));
}

/**
 * The parsed output as the import options want it.
 *
 * @param {Object} data - parsed output
 * @param {Object} scope - the scope imported
 * @param {Object} [options]
 * @param {boolean} [options.skipBaseMapsWithoutAnnotations]
 * @returns {Object} `data`, or a copy without the base maps left out
 */
export default function applyPromptIaImportOptions(
  data,
  scope,
  { skipBaseMapsWithoutAnnotations = false } = {}
) {
  if (!skipBaseMapsWithoutAnnotations) return data;
  const skipped = new Set(
    getBaseMapsWithoutAnnotations(data, scope).map((baseMap) => baseMap.id)
  );
  if (skipped.size === 0) return data;
  return {
    ...data,
    baseMaps: data.baseMaps.filter((baseMap) => !skipped.has(baseMap.id)),
  };
}
