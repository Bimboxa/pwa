import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { isAnnotationLabelNodeId } from "Features/annotations/utils/annotationLabelSelection";

/**
 * Datasets of every annotation node stacked under a screen point, topmost
 * first, one per annotation — the stack Tab cycles through after a click
 * (pickStackStore).
 *
 * Uses elementsFromPoint (not closest), so the annotations lying under the
 * top one are reachable. Label chips and foreign footprints are skipped: the
 * first is its own selection type, the second a projection.
 *
 * @param {number} clientX
 * @param {number} clientY
 * @returns {Array<DOMStringMap>} `dataset` of each annotation node
 *   (nodeId, nodeType, annotationType, nodeListingId, nodeContext…).
 */
export default function collectAnnotationNodesAtClientPoint(clientX, clientY) {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return [];
  const datasets = [];
  const seen = new Set();
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const node = el.closest?.('[data-node-type="ANNOTATION"]');
    const id = node?.dataset?.nodeId;
    if (
      !id ||
      seen.has(id) ||
      isForeignFootprintId(id) ||
      isAnnotationLabelNodeId(id)
    )
      continue;
    seen.add(id);
    datasets.push(node.dataset);
  }
  return datasets;
}
