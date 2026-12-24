import {
  TEXT_CONTENT_FREE,
  TEXT_CONTENT_REFERENTIAL,
} from "../constants/titleBlockContent";

// Text printed by a text annotation of a drawn title block.
// Returns undefined for a fixed text (no template: the drawn text is kept).
//
// `values`: free fields of the document, by field key — a field never filled
// in shows the text drawn in the editor.
// `bindings`: {pageTitle, pageNumber, format, scale} of the document.
// `referentialValues`: by referential key (useReferentials).
export default function resolveDrawnTitleBlockText(
  annotation,
  { values = {}, bindings = {}, referentialValues = {} } = {}
) {
  const content = annotation?.titleBlockContent;
  if (!content) return undefined;

  switch (content.type) {
    case TEXT_CONTENT_FREE:
      return content.fieldKey in values
        ? (values[content.fieldKey] ?? "")
        : (annotation.textContent ?? "");
    case "PAGE_TITLE":
      return bindings.pageTitle ?? "";
    case "PAGE_NUMBER":
      return bindings.pageNumber ?? "";
    case "TODAY":
      return new Date().toLocaleDateString("fr-FR");
    case "FORMAT":
      return bindings.format ?? "";
    case "SCALE":
      return bindings.scale ?? "";
    case TEXT_CONTENT_REFERENTIAL:
      return referentialValues[content.key] ?? "";
    default:
      return undefined;
  }
}
