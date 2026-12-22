import ButtonAutoOutline from "./ButtonAutoOutline";
import IconAutoOutline from "./IconAutoOutline";
import { EDITOR_2D } from "../../constants/commandEditors";
import { NOT_OFFERED_STATE } from "../../utils/getCommandState";
import { TOOL_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

import { getBaseMapVectorImport } from "Features/vectorImport/utils/vectorImportSource";

import { AUTO_OUTLINE_MODE } from "./autoOutlineMode";

export { AUTO_OUTLINE_MODE };

// « Contour auto » (2D): reads the OUTER walls of the main building drawn by
// the VECTORS of the base map (DXF / SVG / PDF vector pack,
// Features/vectorImport) and proposes them as bands, as continuous as
// possible, whose main line runs on the inner face of the wall. Sibling of
// « Ligne auto » (same wall reading, same options, same Space / Escape):
// only offered while the displayed base map carries vectors. The click arms
// the AUTO_OUTLINE mode and runs the detection; the drawing helper shows the
// options (SectionAutoLineOptions), each change runs it again.
export default {
  key: "AUTO_OUTLINE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Contour auto",
  Icon: IconAutoOutline,
  Button: ButtonAutoOutline,
  editors: [EDITOR_2D],
  getState(ctx) {
    if (!getBaseMapVectorImport(ctx.baseMap)?.vectors?.fileName)
      return NOT_OFFERED_STATE;
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (ctx.enabledDrawingMode === AUTO_OUTLINE_MODE) {
      return { enabled: true, active: true };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
};
