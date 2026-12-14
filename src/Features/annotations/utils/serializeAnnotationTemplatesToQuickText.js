import {
  getQuickTextCodeForTemplate,
  getQuickTextColorForTemplate,
} from "../constants/quickTextShapeCodes";

import buildAnnotationTemplateGroupItems from "./buildAnnotationTemplateGroupItems";

// ---------------------------------------------------------------------------
// serializeAnnotationTemplatesToQuickText — existing templates of a listing →
// text of the « Saisie rapide » tab (see parseAnnotationTemplatesQuickText).
//
// Each template gets a `[n]` reference, n = its rank in display order.
// `templates` must already be sorted (sortAnnotationTemplatesByOrder);
// `groups` is the listing registry (empty groups are written too).
//
// Returns { text, refToId: { n: templateId }, colorByRef: { n: color } }.
// ---------------------------------------------------------------------------

export default function serializeAnnotationTemplatesToQuickText(
  templates,
  groups
) {
  const items = buildAnnotationTemplateGroupItems(templates, groups);

  const lines = [];
  const refToId = {};
  const colorByRef = {};
  let ref = 0;

  const pushBlankLine = () => {
    if (lines.length > 0 && lines[lines.length - 1] !== "") lines.push("");
  };

  for (const item of items) {
    if (item.isGroupHeader) {
      pushBlankLine();
      lines.push(item.groupLabel);
    } else if (item.isGroupEnd) {
      // a blank line ends the group: what follows is not part of it
      pushBlankLine();
    } else {
      ref += 1;
      refToId[ref] = item.id;
      const color = getQuickTextColorForTemplate(item);
      if (color) colorByRef[ref] = color;
      const code = getQuickTextCodeForTemplate(item);
      lines.push(`- [${ref}] (${code}) ${(item.label ?? "").trim()}`);
    }
  }

  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

  return { text: lines.join("\n"), refToId, colorByRef };
}
