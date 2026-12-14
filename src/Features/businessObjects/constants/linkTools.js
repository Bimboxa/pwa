import { Brush, Category, FormatPaint } from "@mui/icons-material";

import IconAnnotationLinkAdd from "Features/icons/IconAnnotationLinkAdd";
import IconAnnotationLinkRemove from "Features/icons/IconAnnotationLinkRemove";

import { LINK_TOOL } from "../utils/linkToolSelectors";

// Link tools of a business object, as its row lists them (the tool button of
// ButtonBusinessObjectLinkTool): what a click on the plan does once the tool
// is armed, from the widest to the most precise, inclusion then exclusion.
//   key: getLinkToolKey (utils/linkToolSelectors);
//   tool / mode / partType: the setLinkingBusinessObjectId payload;
//   isExclusion: drawn with a « − » badge.
export const LINK_TOOLS = [
  {
    key: "LINK:TEMPLATE",
    tool: LINK_TOOL.TEMPLATE,
    mode: "LINK",
    label: "Lier un gabarit",
    helper: "Clic sur une annotation : tout son gabarit",
    Icon: Category,
  },
  {
    key: "LINK:ANNOTATION",
    tool: LINK_TOOL.ANNOTATION,
    mode: "LINK",
    label: "Lier une annotation",
    helper: "Clic sur une annotation",
    Icon: IconAnnotationLinkAdd,
  },
  {
    key: "LINK:FACE",
    tool: LINK_TOOL.PART,
    mode: "LINK",
    partType: "FACE",
    label: "Pinceau — lier une face",
    helper: "Clic sur une face d'annotation",
    Icon: FormatPaint,
  },
  {
    key: "LINK:EDGE",
    tool: LINK_TOOL.PART,
    mode: "LINK",
    partType: "EDGE",
    label: "Pinceau — lier une arête",
    helper: "Clic sur une arête d'annotation",
    Icon: Brush,
  },
  {
    key: "EXCLUDE:TEMPLATE",
    tool: LINK_TOOL.TEMPLATE,
    mode: "EXCLUDE",
    isExclusion: true,
    label: "Délier un gabarit",
    helper: "Clic sur une annotation : son gabarit est délié",
    Icon: Category,
  },
  {
    key: "EXCLUDE:ANNOTATION",
    tool: LINK_TOOL.ANNOTATION,
    mode: "EXCLUDE",
    isExclusion: true,
    label: "Exclure une annotation",
    helper: "Clic sur une annotation d'un gabarit lié",
    // the icon carries its own « − »
    Icon: IconAnnotationLinkRemove,
    hasOwnBadge: true,
  },
  {
    key: "EXCLUDE:FACE",
    tool: LINK_TOOL.PART,
    mode: "EXCLUDE",
    partType: "FACE",
    isExclusion: true,
    label: "Pinceau — exclure une face",
    helper: "Clic sur une face d'une annotation liée",
    Icon: FormatPaint,
  },
  {
    key: "EXCLUDE:EDGE",
    tool: LINK_TOOL.PART,
    mode: "EXCLUDE",
    partType: "EDGE",
    isExclusion: true,
    label: "Pinceau — exclure une arête",
    helper: "Clic sur une arête d'une annotation liée",
    Icon: Brush,
  },
];

export function getLinkToolByKey(key) {
  return (
    LINK_TOOLS.find((tool) => tool.key === key) ??
    LINK_TOOLS.find((tool) => tool.key === "LINK:ANNOTATION")
  );
}
