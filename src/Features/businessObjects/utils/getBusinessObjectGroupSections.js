import getBusinessObjectGroupQtyRows from "./getBusinessObjectGroupQtyRows.js";

// Sections of the « Décomposer par groupe » breakdown of a TITLE row: the
// breakdown is read one level up, one section per annotation group feeding
// the title's descendants, each one listing the descendants with their
// quantity in that group (« Fosse 1m x 1m x ht. 2m » → Sol / Paroi / Gorge).
// Sections follow the groups' order, then « Sans groupe »; inside a section
// the rows keep the tree order. A descendant without quantity in a group is
// left out of its section, title descendants are never listed.
// descendants: buildBusinessObjectsTree(objects, {scopeId: title.id}) —
// [{businessObject, depth}], depth 0 = the title's children;
// qtiesByGroupKeyByObjectId: computeBusinessObjectQties();
// annotationGroups: the scope's groups, sorted.
// => [{key, name, isNoGroup, rows: [{id, label, depth, value, qtyLabel}]}]
// — [] when nothing to show.
export default function getBusinessObjectGroupSections({
  descendants,
  qtiesByGroupKeyByObjectId,
  annotationGroups,
} = {}) {
  const sectionByKey = new Map();
  const rowsByKey = new Map();
  (descendants ?? []).forEach(({ businessObject, depth }) => {
    if (businessObject.isTitle) return;
    getBusinessObjectGroupQtyRows({
      unit: businessObject.unit,
      qtiesByGroupKey: qtiesByGroupKeyByObjectId?.[businessObject.id],
      annotationGroups,
    }).forEach(({ key, name, isNoGroup, value, label }) => {
      if (!sectionByKey.has(key)) {
        sectionByKey.set(key, { key, name, isNoGroup });
        rowsByKey.set(key, []);
      }
      rowsByKey.get(key).push({
        id: businessObject.id,
        label: businessObject.label,
        depth,
        value,
        qtyLabel: label,
      });
    });
  });
  // groups' order, the no-group section last
  const orderByKey = new Map(
    (annotationGroups ?? []).map((group, index) => [group.id, index])
  );
  return [...sectionByKey.values()]
    .sort(
      (a, b) =>
        Number(a.isNoGroup) - Number(b.isNoGroup) ||
        (orderByKey.get(a.key) ?? 0) - (orderByKey.get(b.key) ?? 0)
    )
    .map((section) => ({ ...section, rows: rowsByKey.get(section.key) }));
}
