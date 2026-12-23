import IconAnchorNetworkAnnotations from "Features/icons/IconAnchorNetworkAnnotations";

import { EDITOR_2D } from "../../constants/commandEditors";
import ButtonManageAnchorNetworks from "./ButtonManageAnchorNetworks";

// « Annotations du réseau » (2D — Features/anchorNetworks): opens, under its
// button (ButtonManageAnchorNetworks), the panel of the anchor networks of
// the displayed base map — the display option of the annotations (all of
// them / only the ones connected to a network), the networks (select,
// delete) and the annotations connected to them (click = select).
// `active` (filter on) is resolved here from the context.
export default {
  key: "MANAGE_ANCHOR_NETWORKS",
  usesSelection: false,
  keepOnSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Annotations du réseau de points d'ancrage",
  Icon: IconAnchorNetworkAnnotations,
  editors: [EDITOR_2D],
  Button: ButtonManageAnchorNetworks,
  getState(ctx) {
    if (!ctx.selectedScopeId) {
      return { enabled: false, reason: "Sélectionnez un plan de repérage" };
    }
    if (!ctx.baseMap) {
      return { enabled: false, reason: "Sélectionnez un fond de plan" };
    }
    return {
      enabled: true,
      active: Boolean(ctx.showConnectedAnnotationsOnly),
    };
  },
};
