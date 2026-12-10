// Tag keys ("NOMENCLATURE:CATEGORY") of an annotation template: its
// mappingCategories, stored as strings or as {nomenclatureKey, categoryKey}
// objects. Deduped, invalid entries dropped.
//
// Pure module (node --test friendly).
export default function getTemplateTagKeys(annotationTemplate) {
  const items = annotationTemplate?.mappingCategories;
  if (!Array.isArray(items)) return [];
  const keys = [];
  items.forEach((item) => {
    let key = null;
    if (typeof item === "string") key = item.trim();
    else if (item?.nomenclatureKey && item?.categoryKey)
      key = `${item.nomenclatureKey}:${item.categoryKey}`;
    if (!key || !key.includes(":") || keys.includes(key)) return;
    keys.push(key);
  });
  return keys;
}
