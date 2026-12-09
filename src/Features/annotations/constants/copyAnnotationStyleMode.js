// mapEditor.enabledDrawingMode value of the « Copier le style » brush armed
// from ToolbarEditAnnotation. Import-free on purpose: the editors and the
// helper selectors read it without pulling React in.
export const COPY_ANNOTATION_STYLE_MODE = "COPY_ANNOTATION_STYLE";

// Params the brush can copy (mapEditor.copyAnnotationStyleFields keys), in
// the order of the dropdown of the brush button.
export const COPY_ANNOTATION_STYLE_FIELDS = [
  { key: "annotationTemplate", label: "Gabarit" },
  { key: "offsetZ", label: "Offset" },
  { key: "height", label: "Hauteur" },
  { key: "width", label: "Épaisseur" },
];
