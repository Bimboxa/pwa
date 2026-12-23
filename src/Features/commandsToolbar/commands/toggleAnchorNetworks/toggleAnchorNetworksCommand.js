import { setAnchorNetworksVisible } from "Features/anchorNetworks/anchorNetworksSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import IconAnchorNetwork from "Features/icons/IconAnchorNetwork";
import { ANCHOR_NETWORK_ITEM_TYPE } from "Features/anchorNetworks/constants/anchorNetworks";

import { EDITOR_2D } from "../../constants/commandEditors";

// « Afficher les réseaux de points d'ancrage » (2D — Features/anchorNetworks):
// shows / hides the anchor networks of the displayed base map,
// `anchorNetworks.visible`. A view toggle of the session, on by default;
// arming « Dessiner un réseau de points d'ancrage » turns it back on. Shown,
// the networks are drawn over every annotation and their points are snap
// targets; hidden, they are neither drawn nor snappable.
export default {
  key: "TOGGLE_ANCHOR_NETWORKS",
  usesSelection: false,
  // a display toggle: kept on a selection
  keepOnSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Afficher les réseaux de points d'ancrage",
  getLabel: (ctx) =>
    ctx?.anchorNetworksVisible
      ? "Masquer les réseaux de points d'ancrage"
      : "Afficher les réseaux de points d'ancrage",
  Icon: IconAnchorNetwork,
  editors: [EDITOR_2D],
  getState(ctx) {
    return { enabled: true, active: Boolean(ctx.anchorNetworksVisible) };
  },
  run(ctx, { dispatch, store }) {
    // A hidden network cannot stay selected.
    const items = store.getState().selection.selectedItems;
    if (
      ctx.anchorNetworksVisible &&
      items.some((item) => item?.type === ANCHOR_NETWORK_ITEM_TYPE)
    ) {
      dispatch(setSelectedItem(null));
    }
    dispatch(setAnchorNetworksVisible(!ctx.anchorNetworksVisible));
  },
};
