import PlaylistAddCheck from "@mui/icons-material/PlaylistAddCheck";

import { setShowNomenclatures } from "Features/annotationNomenclatures/annotationNomenclaturesSlice";

import { EDITOR_2D } from "../../constants/commandEditors";

// « Afficher les nomenclatures » (Features/annotationNomenclatures): shows /
// hides the nomenclatures of the 2D editor — their tables and their items.
// A view toggle of the session, on by default; creating a nomenclature or
// arming « Ajouter un item » turns it back on.
export default {
  key: "TOGGLE_NOMENCLATURES",
  usesSelection: false,
  // a display toggle: kept on a selection
  keepOnSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Afficher les nomenclatures",
  getLabel: (ctx) =>
    ctx?.showNomenclatures
      ? "Masquer les nomenclatures"
      : "Afficher les nomenclatures",
  Icon: PlaylistAddCheck,
  editors: [EDITOR_2D],
  getState(ctx) {
    return { enabled: true, active: Boolean(ctx.showNomenclatures) };
  },
  run(ctx, { dispatch }) {
    dispatch(setShowNomenclatures(!ctx.showNomenclatures));
  },
};
