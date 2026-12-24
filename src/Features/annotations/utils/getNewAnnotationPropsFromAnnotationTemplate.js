import {
  getConfigurableProps,
  getDefaultsForShape,
  getAnnotationType,
  getAnnotationDrawingShape,
  resolveDrawingShape,
} from "Features/annotations/constants/drawingShapeConfig";
import getImageRefFromEntityImage from "Features/imageAnnotations/utils/getImageRefFromEntityImage";

// Toolbar-editable draft props remembered per template (see mapEditorSlice
// draftPropsByTemplateId). Structural keys (id, type, points, listingId…) are
// deliberately excluded.
export const REMEMBERABLE_DRAFT_KEYS = [
  "height",
  "width",
  "offsetZ",
  "strokeWidth",
  "strokeWidthUnit",
  "fillColor",
  "strokeColor",
  "fillOpacity",
  "strokeOpacity",
  "isLayer",
  "dashLength",
  "dashGap",
  "textColor",
  "fontSize",
];

// Keys that are always copied from template to annotation (beyond configurable props).
const ALWAYS_COPY_KEYS = [
  "listingId",
  "projectId",
  "label",
  "overrideFields",
  "drawingShape",
  "height",
  "offsetZ",
  // Copied at creation so the annotation carries its own isExt value (like
  // height). When unlocked the template is not a read-time fallback, so the
  // default has to be seeded here; when locked the resolver overrides it anyway.
  "isExt",
  // Zone delimitation polygons (zonings module): per-zone templates carry this
  // flag; the commit skips the entity creation for them.
  "isZoneAnnotation",
  // Location templates of a business-objects listing (Ouvrages module): the
  // drawn annotation is the object's main annotation, no entity behind it.
  "isBusinessObjectAnnotation",
  // OBJECT_3D « Représentation 2D » flat fill: carried by the draft so the
  // placement ghost is tinted. Template-owned at read time (the resolver
  // always re-derives them), so the copy on the row is never authoritative.
  "color2DEnabled",
  "color2D",
  // "Afficher l'étiquette": default of the new annotation; the padlock
  // (overrideFields) forces the template value at read time.
  "showLabel",
];

export default function getNewAnnotationPropsFromAnnotationTemplate(
  annotationTemplate,
  rememberedProps // optional: session overrides from mapEditor.draftPropsByTemplateId
) {
  if (!annotationTemplate) return {};

  const drawingShape = resolveDrawingShape(annotationTemplate);
  const defaults = getDefaultsForShape(drawingShape);
  const configurableProps = getConfigurableProps(drawingShape);
  const annotationType = getAnnotationType(drawingShape);

  // Start with defaults for this shape
  const props = { ...defaults };

  // Overlay template values for allowed configurable props
  for (const key of configurableProps) {
    if (
      annotationTemplate[key] !== null &&
      annotationTemplate[key] !== undefined
    ) {
      props[key] = annotationTemplate[key];
    }
  }

  // « Motif » (fillType PATTERN): the embedded pattern and its scale travel
  // with the fill type.
  if (configurableProps.includes("fillType")) {
    for (const key of ["fillPattern", "fillPatternScale"]) {
      if (annotationTemplate[key] !== null && annotationTemplate[key] !== undefined) {
        props[key] = annotationTemplate[key];
      }
    }
  }

  // IMAGE: the template comes hydrated (db.files row + blob: URL inside
  // `image`); the draft must only carry the persistent reference.
  if (props.image !== undefined) {
    props.image = getImageRefFromEntityImage(props.image);
    if (!props.image) delete props.image;
  }

  // Always copy certain structural keys
  for (const key of ALWAYS_COPY_KEYS) {
    if (
      annotationTemplate[key] !== null &&
      annotationTemplate[key] !== undefined
    ) {
      props[key] = annotationTemplate[key];
    }
  }

  // Set annotation type from config (may be overridden later by drawing tool)
  if (annotationType) {
    props.type = annotationType;
  }

  // Link back to template
  props.annotationTemplateId = annotationTemplate.id;

  // BLOCK template (Features/blocks): the draft is an instance of its block
  // — a scope-level templateless row that keeps the template id.
  if (drawingShape === "BLOCK") {
    props.instanceOfBlockId = annotationTemplate.blockId ?? null;
    props.isTemplateless = true;
  }

  // Carry forward drawingShape (a COMPONENT template draws POLYLINE rows)
  if (drawingShape) {
    props.drawingShape = getAnnotationDrawingShape(drawingShape);
  }

  // Overlay the user's last toolbar edits for this template (dimensions +
  // colour) so re-arming restores them as defaults. Only whitelisted, defined
  // keys — fields locked to the template (overrideFields) are hidden in the
  // toolbar, hence never remembered, so the template value stands.
  if (rememberedProps) {
    for (const key of REMEMBERABLE_DRAFT_KEYS) {
      if (rememberedProps[key] !== undefined) {
        props[key] = rememberedProps[key];
      }
    }
  }

  return props;
}
