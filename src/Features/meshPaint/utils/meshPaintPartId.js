// A painted part (db.meshPaints row) selected on its own is a SUB-SELECTION
// of its host annotation, like a segment or an inner line: the selection item
// is the host's NODE item + this part id / type. The host stays the selected
// node (edit popper, back arrow → host), the part gets its own toolbar and
// properties panel.
//
// partId form: "{hostAnnotationId}::MESH_PAINT::{paintId}"

export const MESH_PAINT_PART_TYPE = "MESH_PAINT";

export function buildMeshPaintPartId(hostAnnotationId, paintId) {
  return `${hostAnnotationId}::${MESH_PAINT_PART_TYPE}::${paintId}`;
}

/**
 * @param {string|null|undefined} partId
 * @returns {{hostAnnotationId: string, paintId: string} | null}
 */
export function parseMeshPaintPartId(partId) {
  const [hostAnnotationId, partType, ...rest] = String(partId || "").split(
    "::"
  );
  const paintId = rest.join("::");
  if (partType !== MESH_PAINT_PART_TYPE || !hostAnnotationId || !paintId) {
    return null;
  }
  return { hostAnnotationId, paintId };
}

/**
 * Id of the painted part sub-selected on a selection item, or null.
 *
 * @param {Object|null|undefined} selectedItem - selectionSlice item.
 * @returns {string|null}
 */
export function getSelectedMeshPaintId(selectedItem) {
  if (selectedItem?.type !== "NODE") return null;
  return parseMeshPaintPartId(selectedItem.partId)?.paintId ?? null;
}

/**
 * Selection item of a painted part, from the selection item of its host.
 * `pickKey` tells it apart from the host in the Tab pick stack
 * (pickStackStore), where both share the host's id.
 *
 * @param {Object} hostItem - selection item of the host annotation.
 * @param {string} paintId
 * @returns {Object}
 */
export function buildMeshPaintSelectionItem(hostItem, paintId) {
  const partId = buildMeshPaintPartId(hostItem.id, paintId);
  return {
    ...hostItem,
    partId,
    partType: MESH_PAINT_PART_TYPE,
    pickKey: partId,
  };
}
