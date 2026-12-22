import PentagonIcon from "@mui/icons-material/Pentagon";

import flipStripCommand from "../flipStrip/flipStripCommand";
import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";
import isDoorOpeningSelected from "../../utils/isDoorOpeningSelected";

// « Dessiner — POLYGON » (templateless draft). The toolbar shows a pentagon
// (the shape's rounded square reads as a rectangle). Hotkey S in both
// editors. In 2D the letter stays the door-side flip of a single selected DOOR opening
// (InteractionLayer's own "s" handler): the hotkey yields to it. It also
// yields to « Inverser le sens » (FLIP_STRIP, same letter) while a band /
// calepinage is selected.
export default createTemplatelessDrawCommand("POLYGON", {
  Icon: PentagonIcon,
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  hotkey: {
    key: "s",
    plainOnly: true,
    yieldWhen: (state, ctx) =>
      isDoorOpeningSelected(ctx) || flipStripCommand.getState(ctx).enabled,
  },
});
