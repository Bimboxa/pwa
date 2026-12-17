import AutoFixNormalIcon from "@mui/icons-material/AutoFixNormal";

import ButtonAutoLine from "./ButtonAutoLine";
import { EDITOR_2D } from "../../constants/commandEditors";
import { NOT_OFFERED_STATE } from "../../utils/getCommandState";
import { TOOL_IN_PROGRESS_REASON } from "../../utils/drawToolCommandState";

import { getBaseMapVectorImport } from "Features/vectorImport/utils/vectorImportSource";

import { AUTO_LINE_MODE } from "./autoLineMode";

export { AUTO_LINE_MODE };

// « Ligne auto » (2D): reads the walls drawn by the VECTORS of the base map
// (DXF / SVG / PDF vector pack, Features/vectorImport) — pairs of parallel
// lines — and proposes one line or band per wall, already joined. Only
// offered while the displayed base map carries vectors.
// The click arms the AUTO_LINE mode and runs the detection; the drawing
// helper shows the options (SectionAutoLineOptions), each change runs it
// again. The candidates flash in green, Space creates them in one batch,
// Escape leaves. The template
// armed at that moment, if any, is the one of the created annotations.
export default {
  key: "AUTO_LINE",
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  label: "Ligne auto",
  Icon: AutoFixNormalIcon,
  Button: ButtonAutoLine,
  editors: [EDITOR_2D],
  getState(ctx) {
    if (!getBaseMapVectorImport(ctx.baseMap)?.vectors?.fileName)
      return NOT_OFFERED_STATE;
    if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
    if (ctx.enabledDrawingMode === AUTO_LINE_MODE) {
      return { enabled: true, active: true };
    }
    if (ctx.activeThreedTool) {
      return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
    }
    return { enabled: true };
  },
};
