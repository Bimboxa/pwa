import { REFERENCE_POINT_ITEM_TYPE } from "../constants/referencePoints";

// A reference point as an item of the shared selection slice: no node, like
// the scale figure or a base map.
export function buildReferencePointSelectionItem(id) {
  return { id, type: REFERENCE_POINT_ITEM_TYPE };
}

// Id of the selected reference point (single selection only), else null.
export const selectSelectedReferencePointId = (state) => {
  const items = state.selection.selectedItems;
  return items.length === 1 && items[0]?.type === REFERENCE_POINT_ITEM_TYPE
    ? items[0].id
    : null;
};
