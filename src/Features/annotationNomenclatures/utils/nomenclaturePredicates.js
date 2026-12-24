import { NON_TARGET_TYPES } from "../constants/nomenclatureConstants";

// Pure predicates of the nomenclatures (no hook, no store).

export function isNomenclatureTable(annotation) {
  return annotation?.type === "TABLE" && Boolean(annotation.nomenclature);
}

export function isNomenclatureItem(annotation) {
  return annotation?.type === "LABEL" && Boolean(annotation.isNomenclatureItem);
}

// An annotation « Ajouter un item » can point at: a drawn shape (surface,
// line, point…), never a text, a table, a measure nor another item.
export function isNomenclatureTarget(annotation) {
  if (!annotation?.id || !annotation.type) return false;
  if (NON_TARGET_TYPES.includes(annotation.type)) return false;
  return true;
}

// Key of the nomenclature row describing an annotation: its template, else
// the annotation itself.
export function getNomenclatureKey(annotation) {
  if (!annotation) return null;
  return annotation.annotationTemplateId
    ? `T:${annotation.annotationTemplateId}`
    : `A:${annotation.id}`;
}
