import expandBusinessObjectsTreeByGroup from "./expandBusinessObjectsTreeByGroup.js";
import getBusinessObjectIdsWithQty from "./getBusinessObjectIdsWithQty.js";

// « Ventiler par liste d'annotations » (listing.splitByAnnotationListing) as
// REAL tree rows: the flattened tree (buildBusinessObjectsTree) is repeated
// under one HEADER row per annotation listing feeding the objects, one rank
// lower, each copy reading its quantities in that annotation listing — the
// « Décomposer par groupe » rows included (expandBusinessObjectsTreeByGroup
// runs per section). The headers are numbered like any other row
// (getBusinessObjectsTreeDisplayMeta runs on the result).
//
// Rows returned:
// - HEADER: {businessObject: null, depth: 0, parentPath: "", rowKey,
//   annotationListing: {key, name, isNoListing},
//   annotationListingRole: "HEADER", label, isTitle: true};
// - ITEM: a row of expandBusinessObjectsTreeByGroup, one rank lower, with
//   its rowKey prefixed by the header's, `annotationListing`,
//   annotationListingRole: "ITEM" and `qties` = the row's quantities in the
//   annotation listing (undefined: none).
//
// flatTree: [{businessObject, depth, parentPath}];
// sections: getBusinessObjectAnnotationListingSections();
// annotationGroups / getUnit: see expandBusinessObjectsTreeByGroup;
// qtyOnly (« Qté » toggle): each section only keeps the objects having a
// quantity in its annotation listing, and their ancestors.
export default function expandBusinessObjectsTreeByAnnotationListing(
  flatTree,
  { sections, annotationGroups, getUnit, qtyOnly = false } = {}
) {
  const tree = flatTree ?? [];
  const businessObjects = tree.map(({ businessObject }) => businessObject);
  const expanded = [];

  (sections ?? []).forEach((section) => {
    const { key, name, isNoListing } = section;
    const annotationListing = { key, name, isNoListing };
    const headerKey = getAnnotationListingRowKey(key);
    expanded.push({
      businessObject: null,
      depth: 0,
      parentPath: "",
      rowKey: headerKey,
      annotationListing,
      annotationListingRole: "HEADER",
      label: name,
      isTitle: true,
    });

    let sectionTree = tree;
    if (qtyOnly) {
      const idSet = getBusinessObjectIdsWithQty({
        businessObjects,
        qtiesByObjectId: section.qtiesByObjectId,
        getUnit,
      });
      sectionTree = tree.filter(({ businessObject }) =>
        idSet.has(businessObject.id)
      );
    }

    expandBusinessObjectsTreeByGroup(sectionTree, {
      qtiesByGroupKeyByObjectId: section.qtiesByGroupKeyByObjectId,
      annotationGroups,
      getUnit,
    }).forEach((row) => {
      expanded.push({
        ...row,
        depth: row.depth + 1,
        rowKey: `${headerKey}::${row.rowKey}`,
        annotationListing,
        annotationListingRole: "ITEM",
        qties: row.group
          ? row.qties
          : section.qtiesByObjectId?.[row.businessObject.id],
      });
    });
  });

  return expanded;
}

export function getAnnotationListingRowKey(annotationListingKey) {
  return `annotationListing::${annotationListingKey}`;
}
