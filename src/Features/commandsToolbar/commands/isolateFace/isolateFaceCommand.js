import IconIsolateFace from "Features/icons/IconIsolateFace";

import { setIsolateFaceModeActive } from "Features/threedEditor/threedEditorSlice";

import { EDITOR_3D } from "../../constants/commandEditors";
import { getThreedToolState } from "../../utils/drawToolCommandState";

// « Isoler une face » (3D): threedEditor mode toggle — the button also
// disarms it. No hotkey: « S » is the « Dessiner — Surface » command's
// (DRAW_POLYGON).
export default {
  key: "ISOLATE_FACE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Isoler une face",
  Icon: IconIsolateFace,
  editors: [EDITOR_3D],
  getState: (ctx) => getThreedToolState(ctx, ["ISOLATE_FACE"]),
  run(ctx, { dispatch, store }) {
    dispatch(
      setIsolateFaceModeActive(
        !store.getState().threedEditor.isolateFaceMode.active
      )
    );
  },
};
