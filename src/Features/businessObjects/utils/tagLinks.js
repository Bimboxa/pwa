// Links of a business object to annotation TAGS ("Configuration par tag"):
// a tag is a mapping category carried by annotation templates
// (annotationTemplate.mappingCategories, key "NOMENCLATURE:CATEGORY"). A tag
// link is a RULE, not a live link: "Mettre à jour les liens" turns it into
// template links (linkedTemplateIds + qtyFormulas, see getTagLinksPatch) for
// every template of the scope carrying the tag.
//
// Storage: businessObject.tagLinks = [{tagKey, formula}], same precedent as
// linkedTemplateIds (no Dexie bump, whitelisted in useUpdateBusinessObject).
// formula "" = the default formula of the object's unit.
//
// Pure module (node --test friendly): keep the imports relative with .js.

export function getTagLinks(businessObject) {
  const items = businessObject?.tagLinks;
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const result = [];
  items.forEach((item) => {
    const tagKey = item?.tagKey;
    if (typeof tagKey !== "string" || !tagKey || seen.has(tagKey)) return;
    seen.add(tagKey);
    result.push({
      tagKey,
      formula: typeof item.formula === "string" ? item.formula.trim() : "",
    });
  });
  return result;
}

// Next tagLinks after linking the given tags (deduped, default formula).
export function addTagLinks(businessObject, tagKeys) {
  const next = getTagLinks(businessObject);
  (tagKeys ?? []).forEach((tagKey) => {
    if (typeof tagKey !== "string" || !tagKey) return;
    if (next.some((item) => item.tagKey === tagKey)) return;
    next.push({ tagKey, formula: "" });
  });
  return next;
}

// Next tagLinks after removing the given tag.
export function removeTagLink(businessObject, tagKey) {
  return getTagLinks(businessObject).filter((item) => item.tagKey !== tagKey);
}

// Next tagLinks after editing the formula of one tag ("" = default formula).
export function setTagLinkFormula(businessObject, tagKey, formula) {
  const text = typeof formula === "string" ? formula.trim() : "";
  return getTagLinks(businessObject).map((item) =>
    item.tagKey === tagKey ? { tagKey, formula: text } : item
  );
}
