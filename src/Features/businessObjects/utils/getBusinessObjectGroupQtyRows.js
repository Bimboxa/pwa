import getBusinessObjectQtyValue from "./getBusinessObjectQtyValue.js";
import getBusinessObjectQtyLabel from "./getBusinessObjectQtyLabel.js";
import { NO_ANNOTATION_GROUP_KEY } from "../../annotationGroups/utils/annotationGroupKeys.js";

export const NO_GROUP_LABEL = "Sans groupe";

// Rows of the « Décomposer par groupe » breakdown of a business object:
// one row per annotation group feeding it, in the groups' order, then the
// "Sans groupe" row (annotations out of any group) when there is one.
// unit: the unit the object's quantity is read in; qtiesByGroupKey:
// computeBusinessObjectQties().qtiesByGroupKeyByObjectId[objectId];
// annotationGroups: the scope's groups, sorted.
// => [{key, name, isNoGroup, value, label}] — [] when nothing to show.
export default function getBusinessObjectGroupQtyRows({
  unit,
  qtiesByGroupKey,
  annotationGroups,
} = {}) {
  if (!qtiesByGroupKey) return [];
  const toRow = (key, name, isNoGroup) => {
    const qties = qtiesByGroupKey[key];
    if (!qties) return null;
    const value = getBusinessObjectQtyValue(unit, qties);
    if (value == null) return null;
    return {
      key,
      name,
      isNoGroup,
      value,
      label: getBusinessObjectQtyLabel(unit, qties),
    };
  };
  return [
    ...(annotationGroups ?? []).map((group) =>
      toRow(group.id, group.name, false)
    ),
    toRow(NO_ANNOTATION_GROUP_KEY, NO_GROUP_LABEL, true),
  ].filter(Boolean);
}
