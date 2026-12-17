import PentagonIcon from "@mui/icons-material/Pentagon";

import isOpeningAnnotation, {
  getOpeningType,
} from "Features/annotations/utils/isOpeningAnnotation";

import createTemplatelessDrawCommand from "../../utils/createTemplatelessDrawCommand";

// « Dessiner — POLYGON » (templateless draft). The toolbar shows a pentagon
// (the shape's rounded square reads as a rectangle). Hotkey S in both
// editors. In 2D the letter stays the door-side flip of a single selected DOOR opening
// (InteractionLayer's own "s" handler): the hotkey yields to it.
export default createTemplatelessDrawCommand("POLYGON", {
  Icon: PentagonIcon,
  usesSelection: false,
  tags: ["DRAWING_COMMAND"],
  hotkey: {
    key: "s",
    plainOnly: true,
    yieldWhen: (state, ctx) =>
      isOpeningAnnotation(ctx.selectedAnnotation) &&
      getOpeningType(ctx.selectedAnnotation) === "DOOR",
  },
});
