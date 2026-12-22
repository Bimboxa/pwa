import getBusinessObjectQtyValue from "./getBusinessObjectQtyValue.js";

// « Qté » toggle of the business-objects tree: ids (Set) of the objects
// having a quantity in their own unit, and of their ancestors.
//
// businessObjects: rows of the listing;
// qtiesByObjectId: useBusinessObjectQties();
// getUnit (optional): unit an object's quantity is read in (tasks read it
// in their ratio unit) — default: businessObject.unit.
export default function getBusinessObjectIdsWithQty({
  businessObjects,
  qtiesByObjectId,
  getUnit,
}) {
  const unitOf = getUnit ?? ((businessObject) => businessObject.unit);
  const objectById = new Map((businessObjects ?? []).map((o) => [o.id, o]));
  const ids = new Set();
  objectById.forEach((businessObject) => {
    const value = getBusinessObjectQtyValue(
      unitOf(businessObject),
      qtiesByObjectId?.[businessObject.id]
    );
    if (!value) return;
    // the object and its ancestors (cycle guard: stop on a known id)
    let current = businessObject;
    while (current && !ids.has(current.id)) {
      ids.add(current.id);
      current = current.parentId ? objectById.get(current.parentId) : null;
    }
  });
  return ids;
}
