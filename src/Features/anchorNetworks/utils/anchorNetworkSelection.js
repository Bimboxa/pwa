import { ANCHOR_NETWORK_ITEM_TYPE } from "../constants/anchorNetworks";

// An anchor network as an item of the shared selection slice: no node, like
// a reference point.
export function buildAnchorNetworkSelectionItem(id) {
  return { id, type: ANCHOR_NETWORK_ITEM_TYPE };
}

// Id of the selected anchor network (single selection only), else null.
export const selectSelectedAnchorNetworkId = (state) => {
  const items = state.selection.selectedItems;
  return items.length === 1 && items[0]?.type === ANCHOR_NETWORK_ITEM_TYPE
    ? items[0].id
    : null;
};
