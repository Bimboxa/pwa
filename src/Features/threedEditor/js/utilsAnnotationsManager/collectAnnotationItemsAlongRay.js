import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";

/**
 * Selection items of every annotation crossed by a pick ray, nearest first,
 * one per annotation — the stack Tab cycles through after a click
 * (pickStackStore).
 *
 * Same skipping rules as the selection click: base map images and GLB scene
 * faces are not annotations, mailles (userData.mesh3dId) are their own node
 * type, and a foreign footprint is a projection, not a selectable annotation.
 *
 * @param {Array<{object: Object}>} intersects - distance-sorted hits.
 * @returns {Array<Object>} selection items (selectionSlice.selectedItems).
 */
export default function collectAnnotationItemsAlongRay(intersects) {
  const items = [];
  const seen = new Set();
  for (const intersect of intersects ?? []) {
    let object = intersect?.object;
    if (object?.userData?.isBasemap || object?.userData?.isScene3dGlb) continue;

    while (object) {
      if (object.userData?.mesh3dId) break;
      if (object.userData?.nodeId) {
        const {
          nodeId,
          nodeType,
          annotationType,
          listingId,
          annotationTemplateId,
        } = object.userData;
        if (
          nodeType === "ANNOTATION" &&
          !seen.has(nodeId) &&
          !isForeignFootprintId(nodeId)
        ) {
          seen.add(nodeId);
          items.push({
            id: nodeId,
            nodeId,
            type: "NODE",
            nodeType,
            annotationType,
            listingId,
            annotationTemplateId,
          });
        }
        break;
      }
      object = object.parent;
    }
  }
  return items;
}
