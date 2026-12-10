import IconExtrudeFace from "Features/icons/IconExtrudeFace";

import { setExtrudeModeActive } from "Features/threedEditor/threedEditorSlice";

import { EDITOR_3D } from "../../constants/commandEditors";
import { getThreedToolState } from "../../utils/drawToolCommandState";

// « Extruder » (E, 3D): threedEditor mode toggle. In 2D the letter is
// « Évider » (hollowOut command) with a surface / line selected, else
// « Personnage » (toggleScaleFigure command, when the organisation offers
// it); outside these, « Élévation » of the right panel
// (useRightPanelToolHotkeys yields through the hotkey claims).
export default {
  key: "EXTRUDE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Extruder",
  Icon: IconExtrudeFace,
  editors: [EDITOR_3D],
  hotkey: { key: "e" },
  getState: (ctx) => getThreedToolState(ctx, ["EXTRUDE"]),
  run(ctx, { dispatch, store }) {
    dispatch(
      setExtrudeModeActive(!store.getState().threedEditor.extrudeMode.active)
    );
  },
};
