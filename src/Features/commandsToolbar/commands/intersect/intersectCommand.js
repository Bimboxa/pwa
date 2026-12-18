import { setIntersectModeActive } from "Features/threedEditor/threedEditorSlice";

import IconIntersect from "Features/icons/IconIntersect";

import { isIntersectable } from "Features/annotationIntersection/services/intersectAnnotationsService";

import { EDITOR_3D } from "../../constants/commandEditors";
import { getThreedToolState } from "../../utils/drawToolCommandState";
import { getSelectionGate } from "../../utils/selectionCommandState";

const SELECTION_REASON =
  "Sélectionnez au moins deux annotations (surfaces, lignes ou mailles 3D)";

// « Intersection » (3D — Features/annotationIntersection): arms the tool on
// the selected annotations. They turn see-through and the curve along which
// they go through each other blinks in fluo green; the drawing helper holds
// the « Transformer en mesh les objets 3D paramétriques » option. Espace
// draws the curve on every mesh in one go (each annotation stays one
// annotation; the part of a face on each side of the curve can then be
// selected and deleted), Escape leaves without writing. Toggles off when
// armed.
export default {
  key: "INTERSECT",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Intersection",
  Icon: IconIntersect,
  editors: [EDITOR_3D],
  getState(ctx) {
    if (ctx.viewerKey === "MESHES") {
      return { enabled: false, reason: "Disponible dans le module Dessin" };
    }
    const toolState = getThreedToolState(ctx, ["INTERSECT"]);
    if (!toolState.enabled || toolState.active) return toolState;
    const gate = getSelectionGate(ctx, { min: 2 });
    if (gate) return gate;
    if (ctx.selectedAnnotations.filter(isIntersectable).length < 2) {
      return { enabled: false, reason: SELECTION_REASON };
    }
    return { enabled: true };
  },
  run(ctx, { dispatch, store }) {
    if (store.getState().threedEditor.intersectMode.active) {
      dispatch(setIntersectModeActive(false));
      return;
    }
    dispatch(
      setIntersectModeActive({
        annotationIds: ctx.selectedAnnotations
          .filter(isIntersectable)
          .map(({ id }) => id),
      })
    );
  },
};
