import { getNomenclatureRowNumber } from "./nomenclatureTable";
import {
  isNomenclatureItem,
  isNomenclatureTable,
} from "./nomenclaturePredicates";

// Display pass of a viewer's annotations list:
// - `show: false` drops the nomenclatures (tables + items);
// - each item gets `nomenclatureNumber`, the text of the first column of its
//   row READ NOW — renumbering a row in the table renumbers its items.
// Rows without nomenclature keep their reference; the input array is
// returned as is when nothing changes.
//
// Pure: node-testable.
export default function applyNomenclatureDisplay(annotations, { show = true } = {}) {
  if (!annotations?.length) return annotations;
  const hasAny = annotations.some(
    (a) => isNomenclatureItem(a) || isNomenclatureTable(a)
  );
  if (!hasAny) return annotations;

  if (!show) {
    return annotations.filter(
      (a) => !isNomenclatureItem(a) && !isNomenclatureTable(a)
    );
  }

  const tableById = new Map(
    annotations.filter(isNomenclatureTable).map((a) => [a.id, a.table])
  );
  return annotations.map((annotation) => {
    if (!isNomenclatureItem(annotation)) return annotation;
    const table = tableById.get(annotation.nomenclatureId);
    if (!table) return annotation;
    const number = getNomenclatureRowNumber(
      table,
      annotation.nomenclatureRowId
    );
    if (annotation.nomenclatureNumber === number) return annotation;
    return { ...annotation, nomenclatureNumber: number };
  });
}
