import db from "App/db/db";

import { isNomenclatureTable } from "../utils/nomenclaturePredicates";
import planNomenclatureSync from "../utils/planNomenclatureSync";
import { getNomenclatureSourceLabels } from "./nomenclatureRows";

// Rewrites the designations of a nomenclature whose sources were renamed
// (planNomenclatureSync). Derived content: written without undo entry —
// undoing the rename of the template re-derives the row.
//   → true when the table was written
export default async function applyNomenclatureSyncService({
  nomenclatureId,
}) {
  const row = await db.annotations.get(nomenclatureId);
  if (!isNomenclatureTable(row) || row.deletedAt) return false;

  const labelsByKey = await getNomenclatureSourceLabels(
    (row.nomenclature?.items ?? []).map((item) => item?.key)
  );
  const plan = planNomenclatureSync({
    table: row.table,
    nomenclature: row.nomenclature,
    labelsByKey,
  });
  if (!plan) return false;

  await db.transaction("rw", db.annotations, async (tx) => {
    tx.skipUndo = true;
    await db.annotations.update(row.id, {
      table: plan.table,
      nomenclature: plan.nomenclature,
    });
  });
  return true;
}
