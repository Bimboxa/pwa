import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";

import { canFavoriteBaseMap } from "Features/baseMapFavorites/services/buildBaseMapFavoriteSnapshot";

import { ALL_EDITORS } from "../../constants/commandEditors";
import ButtonFavoriteBaseMap from "./ButtonFavoriteBaseMap";

// « Ajouter le fond de plan aux favoris » (Features/baseMapFavorites): the
// heart saves the main base map, its DISPLAYED annotations (hidden listings /
// templates / layers and « Masquer l'annotation » left out) and the listings
// + templates they come from, as a favorite kept on the device. A new base
// map is then created from it in any project (« Favoris » card of the base
// map creation section), with new listings.
// First press: a dialog names the favorite. Next presses on the same base
// map: the dialog offers to update the favorite, or to remove it. The heart
// is filled while the base map is a favorite (resolved by the button).
// Local to the device and read-only on the project: offered in a read-only
// scope too. Not a DRAWING_COMMAND, but it needs a base map.
export default {
  key: "FAVORITE_BASE_MAP",
  usesSelection: false,
  label: "Ajouter le fond de plan aux favoris",
  Icon: FavoriteBorderIcon,
  editors: ALL_EDITORS,
  Button: ButtonFavoriteBaseMap,
  getState(ctx) {
    if (!ctx.baseMap?.id) {
      return { enabled: false, reason: "Aucun fond de plan affiché" };
    }
    if (!canFavoriteBaseMap(ctx.baseMap)) {
      return {
        enabled: false,
        reason: "Ce type de fond de plan ne peut pas être mis en favori",
      };
    }
    if (ctx.annotationsLoading) {
      return { enabled: false, reason: "Chargement des annotations…" };
    }
    return { enabled: true };
  },
};
