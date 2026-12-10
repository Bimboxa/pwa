import db from "App/db/db";

import getTagLinksPatch from "../utils/getTagLinksPatch";
import getHoursRatioUnit from "../utils/getHoursRatioUnit";
import { getDefaultQtyFormula } from "../utils/qtyFormula";

// "Mettre à jour les liens": turns the tag links of the given business
// objects (businessObject.tagLinks) into template links (linkedTemplateIds +
// qtyFormulas, see getTagLinksPatch — add only, the tag formula overwrites),
// in one transaction. The rows are re-read inside the transaction.
// annotationTemplates: the templates of the scope (tags are looked up in
// them); hasHoursBudget: tasks read their quantity in the ratio unit.
// => {updatedCount, linkedCount}: objects written, templates newly linked.
export default async function syncBusinessObjectsTagLinksService({
  businessObjectIds,
  annotationTemplates,
  hasHoursBudget = false,
}) {
  const ids = (businessObjectIds ?? []).filter(Boolean);
  if (ids.length === 0) return { updatedCount: 0, linkedCount: 0 };

  return db.transaction("rw", db.businessObjects, async () => {
    const businessObjects = (await db.businessObjects.bulkGet(ids)).filter(
      (o) => o && !o.deletedAt
    );

    const updates = [];
    let linkedCount = 0;
    businessObjects.forEach((businessObject) => {
      const unit = hasHoursBudget
        ? getHoursRatioUnit(businessObject)
        : businessObject.unit;
      const patch = getTagLinksPatch(businessObject, annotationTemplates, {
        defaultFormula: getDefaultQtyFormula(unit),
      });
      if (!patch) return;
      updates.push({ key: businessObject.id, changes: patch.changes });
      linkedCount += patch.linkedCount;
    });

    if (updates.length > 0) await db.businessObjects.bulkUpdate(updates);
    return { updatedCount: updates.length, linkedCount };
  });
}
