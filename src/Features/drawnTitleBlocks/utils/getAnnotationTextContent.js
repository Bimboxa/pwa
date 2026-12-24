import {
  TEXT_CONTENT_FIXED,
  TEXT_CONTENT_FREE,
  getTextContentType,
} from "../constants/titleBlockContent";

// Content of a text annotation in a drawn title block: its own « Contenu »
// (annotation.textContentType / textContentKey) when set, else the one of
// its template; a text without template and without own content is fixed.
// A « Libre » text is a field keyed by its name: annotation.textContentLabel,
// else the template name (texts of the same template share one value).
// Returns null (fixed text) or {type, key?, fieldKey?}.
export default function getAnnotationTextContent(annotation, template) {
  const ownType = annotation?.textContentType;
  if (ownType === TEXT_CONTENT_FIXED) return null;
  if (!ownType && !template) return null;

  const source = ownType ? annotation : template;
  const type = getTextContentType(source.textContentType);
  const content = { type };
  if (type === TEXT_CONTENT_FREE) {
    content.fieldKey =
      annotation?.textContentLabel?.trim() ||
      template?.label?.trim() ||
      "Texte";
  } else if (source.textContentKey) {
    content.key = source.textContentKey;
  }
  return content;
}
