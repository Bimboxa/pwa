import IconIsolateSegment from "Features/icons/IconIsolateSegment";

import { EDITOR_2D } from "../../constants/commandEditors";
import createToolGroupCommand from "../../utils/createToolGroupCommand";

// « Isoler un segment » (2D — Features/isolateSegment). No hotkey: « S » is
// the « Dessiner — Surface » command's (DRAW_POLYGON).
export default createToolGroupCommand({
  key: "ISOLATE_SEGMENT",
  // The cut targets the clicked annotation, but cutting is a natural next
  // step on a selected one: kept in the toolbar on a selection.
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Isoler un segment",
  Icon: IconIsolateSegment,
  editors: [EDITOR_2D],
});
