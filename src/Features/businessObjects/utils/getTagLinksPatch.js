import { getTagLinks } from "./tagLinks.js";
import getTemplateTagKeys from "./getTemplateTagKeys.js";
import {
  addLinkedTemplateIds,
  getLinkedTemplateIds,
} from "./linkedTemplateIds.js";
import setQtyFormulaForTemplate from "./setQtyFormulaForTemplate.js";
import {
  getQtyFormulasByTemplateId,
  normalizeQtyFormula,
} from "./qtyFormula.js";

// "Mettre à jour les liens": template links a business object gets from its
// tag links (businessObject.tagLinks, see tagLinks.js).
// - ADD ONLY: every template carrying a linked tag is linked by template; a
//   template link is never removed (a tag dropped from the object, or from a
//   template, leaves the existing links alone).
// - The tag's formula OVERWRITES the formula of the templates it links ("" =
//   back to the default formula). A template carrying several linked tags
//   takes the formula of the first one in tagLinks.
// annotationTemplates: the templates the tags are looked up in (the scope's);
// defaultFormula: default formula of the object's unit (getDefaultQtyFormula).
// => {changes: {linkedTemplateIds?, qtyFormulas?}, linkedCount} — linkedCount
// = templates newly linked — or null when nothing changes.
export default function getTagLinksPatch(
  businessObject,
  annotationTemplates,
  { defaultFormula = null } = {}
) {
  const tagLinks = getTagLinks(businessObject);
  if (tagLinks.length === 0) return null;

  // template id → formula of the first linked tag it carries
  const formulaByTemplateId = new Map();
  tagLinks.forEach(({ tagKey, formula }) => {
    (annotationTemplates ?? []).forEach((template) => {
      if (!template?.id || formulaByTemplateId.has(template.id)) return;
      if (getTemplateTagKeys(template).includes(tagKey))
        formulaByTemplateId.set(template.id, formula);
    });
  });
  if (formulaByTemplateId.size === 0) return null;

  const changes = {};

  const currentIds = getLinkedTemplateIds(businessObject);
  const nextIds = addLinkedTemplateIds(businessObject, [
    ...formulaByTemplateId.keys(),
  ]);
  const linkedCount = nextIds.length - currentIds.length;
  if (linkedCount > 0) changes.linkedTemplateIds = nextIds;

  const currentFormulas = getQtyFormulasByTemplateId(businessObject);
  let qtyFormulas = businessObject.qtyFormulas;
  let formulasChanged = false;
  formulaByTemplateId.forEach((formula, templateId) => {
    const current =
      currentFormulas?.[templateId]?.formula ?? defaultFormula ?? "";
    const next = formula || defaultFormula || "";
    if (normalizeQtyFormula(current) === normalizeQtyFormula(next)) return;
    qtyFormulas = setQtyFormulaForTemplate(
      qtyFormulas,
      templateId,
      formula,
      defaultFormula
    );
    formulasChanged = true;
  });
  if (formulasChanged) changes.qtyFormulas = qtyFormulas;

  if (Object.keys(changes).length === 0) return null;
  return { changes, linkedCount };
}
