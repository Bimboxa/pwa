import {
  isNomenclatureItem,
  isNomenclatureTable,
} from "./nomenclaturePredicates";

// Nomenclature (TABLE annotation) « Ajouter un item » adds to, among the
// annotations of the displayed base map:
//   1. the selected nomenclature, or the one of the selected item;
//   2. the one last used (`activeNomenclatureId`);
//   3. the last drawn one.
// null: the base map has no nomenclature.
//
// Pure: no hook, no store.
export default function resolveActiveNomenclature({
  annotations,
  selectedAnnotation,
  activeNomenclatureId,
  baseMapId,
}) {
  const nomenclatures = (annotations ?? []).filter(
    (a) => isNomenclatureTable(a) && (!baseMapId || a.baseMapId === baseMapId)
  );
  if (nomenclatures.length === 0) return null;

  const selectedId = isNomenclatureTable(selectedAnnotation)
    ? selectedAnnotation.id
    : isNomenclatureItem(selectedAnnotation)
      ? selectedAnnotation.nomenclatureId
      : null;
  return (
    nomenclatures.find((a) => a.id === selectedId) ??
    nomenclatures.find((a) => a.id === activeNomenclatureId) ??
    nomenclatures[nomenclatures.length - 1]
  );
}
