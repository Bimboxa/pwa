import IconOffsetZone from "Features/icons/IconOffsetZone";
import { setShowOffsetZones } from "Features/popperMapListings/popperMapListingsSlice";
import { OFFSET_ZONE_MODULE_KEYS } from "Features/offsetZones/utils/offsetZonePredicates";

import { ALL_EDITORS } from "../../constants/commandEditors";

// « Afficher les zones décalées » (Fonds de plan and Dessin modules, 2D and
// 3D — Features/offsetZones): shows / hides the outlines of the offset
// zones, `popperMapListings.showOffsetZones`. A view toggle of the session,
// on by default; arming « Dessiner une zone décalée » turns it back on.
export default {
  key: "TOGGLE_OFFSET_ZONES",
  usesSelection: false,
  // a display toggle: kept on a selection
  keepOnSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Afficher les zones décalées",
  getLabel: (ctx) =>
    ctx?.showOffsetZones
      ? "Masquer les zones décalées"
      : "Afficher les zones décalées",
  Icon: IconOffsetZone,
  editors: ALL_EDITORS,
  getState(ctx) {
    if (!OFFSET_ZONE_MODULE_KEYS.includes(ctx.viewerKey)) {
      return {
        enabled: false,
        reason: "Réservé aux modules Fonds de plan et Dessin",
      };
    }
    return { enabled: true, active: Boolean(ctx.showOffsetZones) };
  },
  run(ctx, { dispatch }) {
    dispatch(setShowOffsetZones(!ctx.showOffsetZones));
  },
};
