import getBusinessObjectGroupQtyRows from "./getBusinessObjectGroupQtyRows.js";
import getBusinessObjectGroupSections from "./getBusinessObjectGroupSections.js";

// « Décomposer par groupe » (businessObject.splitByGroup) as REAL tree rows:
// the flattened tree (buildBusinessObjectsTree) gets one extra rank, the
// annotation groups, so the breakdown rows are numbered, styled and soloed
// like any other row (getBusinessObjectsTreeDisplayMeta runs on the result).
//
// - TITLE flagged splitByGroup: under the title, one HEADER row per
//   annotation group feeding its descendants (isTitle: the group has no
//   quantity of its own), then the descendants having a quantity in that
//   group, one rank lower. The title's real descendants are NOT repeated
//   after the groups. Without any quantity yet, the real descendants are
//   kept (nothing to break down).
// - OBJECT flagged splitByGroup: one row per annotation group feeding it,
//   right under it, before its children.
//
// Rows added (the others are the tree's entries + rowKey = the object id):
//   {businessObject,   // HEADER: the title; else the object counted
//    depth, parentPath,
//    rowKey,           // unique key of the row
//    group: {key, name, isNoGroup},
//    groupRole: "HEADER" | "ITEM",
//    label,            // text of the row
//    isTitle,          // read by getBusinessObjectsTreeDisplayMeta
//    qties}            // ITEM: the object's quantities in the group
//
// flatTree: [{businessObject, depth, parentPath}];
// qtiesByGroupKeyByObjectId: computeBusinessObjectQties();
// annotationGroups: the scope's groups, sorted;
// getUnit (optional): unit an object's quantity is read in (tasks read it
// in their ratio unit) — default: businessObject.unit.
export default function expandBusinessObjectsTreeByGroup(
  flatTree,
  { qtiesByGroupKeyByObjectId, annotationGroups, getUnit } = {}
) {
  const tree = flatTree ?? [];
  const unitOf = getUnit ?? ((businessObject) => businessObject.unit);
  const expanded = [];

  let index = 0;
  while (index < tree.length) {
    const entry = tree[index];
    const { businessObject, depth, parentPath } = entry;
    expanded.push({ ...entry, rowKey: businessObject.id });
    index += 1;
    if (!businessObject.splitByGroup) continue;

    if (!businessObject.isTitle) {
      getBusinessObjectGroupQtyRows({
        unit: unitOf(businessObject),
        qtiesByGroupKey: qtiesByGroupKeyByObjectId?.[businessObject.id],
        annotationGroups,
      }).forEach(({ key, name, isNoGroup }) => {
        expanded.push({
          businessObject,
          depth: depth + 1,
          parentPath,
          rowKey: getGroupRowKey(businessObject.id, key),
          group: { key, name, isNoGroup },
          groupRole: "ITEM",
          label: name,
          isTitle: false,
          qties: qtiesByGroupKeyByObjectId[businessObject.id][key],
        });
      });
      continue;
    }

    // title: its descendants = the following entries, deeper than it
    let end = index;
    while (end < tree.length && tree[end].depth > depth) end += 1;
    const descendants = tree.slice(index, end);
    const objectById = new Map(
      descendants.map((descendant) => [
        descendant.businessObject.id,
        descendant.businessObject,
      ])
    );
    const sections = getBusinessObjectGroupSections({
      descendants,
      qtiesByGroupKeyByObjectId,
      annotationGroups,
    });
    if (sections.length === 0) continue;

    sections.forEach(({ key, name, isNoGroup, rows }) => {
      const group = { key, name, isNoGroup };
      expanded.push({
        businessObject,
        depth: depth + 1,
        parentPath,
        rowKey: getGroupRowKey(businessObject.id, key),
        group,
        groupRole: "HEADER",
        label: name,
        isTitle: true,
      });
      // ranks under the group: the listed rows only (a sub title is never
      // listed), so the depths are compacted — no gap in the numbering
      const openDepths = [];
      rows.forEach((row) => {
        while (openDepths.length && openDepths.at(-1) >= row.depth)
          openDepths.pop();
        const rank = openDepths.length;
        openDepths.push(row.depth);
        const object = objectById.get(row.id);
        expanded.push({
          businessObject: object,
          depth: depth + 2 + rank,
          parentPath,
          rowKey: `${getGroupRowKey(businessObject.id, key)}::${row.id}`,
          group,
          groupRole: "ITEM",
          label: row.label,
          isTitle: false,
          qties: qtiesByGroupKeyByObjectId[row.id][key],
        });
      });
    });
    // the real descendants are replaced by the groups
    index = end;
  }

  return expanded;
}

function getGroupRowKey(businessObjectId, groupKey) {
  return `${businessObjectId}::group::${groupKey}`;
}
