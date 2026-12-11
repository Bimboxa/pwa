import { useMemo } from "react";
import { useSelector } from "react-redux";

import useAnnotationTemplates from "./useAnnotationTemplates";
import useListings from "Features/listings/hooks/useListings";
import { resolveShapeCategory } from "Features/annotations/constants/drawingShapes.jsx";
import {
  resolveDrawingShape,
  resolveDrawingShapeFromType,
  getAnnotationDrawingShape,
  getAnnotationType,
  getGeometryKindFromShape,
  getGeometryKindFromType,
} from "Features/annotations/constants/drawingShapeConfig";
import getEffectiveAnnotationType from "Features/annotations/utils/getEffectiveAnnotationType";
import isPolylineSurfaceRow from "Features/annotations/utils/isPolylineSurfaceRow";
import sortAnnotationTemplatesInPanelOrder from "Features/annotations/utils/sortAnnotationTemplatesInPanelOrder";
import { isComponentShape } from "Features/annotationComponents/utils/isComponentTemplate";

// Lines and surfaces share compatible geometry, so they are interchangeable.
// Points can only clone to other points.
const COMPATIBLE_SHAPE_CATEGORIES = {
  polyline: ["polyline", "rectangle"],
  rectangle: ["polyline", "rectangle"],
  circle: ["circle"],
};

function getTemplateShape(template) {
  return resolveDrawingShape(template);
}

// Reference shape of `annotation`: its current template's, unless that
// template's geometry family no longer matches the annotation's (the template
// was re-shaped after the annotation was drawn, e.g. a POLYGON template turned
// into a LABEL one): the annotation's own shape then drives the list, so the
// row can be re-templated to a compatible model.
function getReferenceShape(annotation, currentTemplate) {
  const annotationType = getEffectiveAnnotationType(annotation);
  const annotationKind = getGeometryKindFromType(annotationType);
  const templateShape = getTemplateShape(currentTemplate);
  const referenceShape =
    annotationKind && getGeometryKindFromShape(templateShape) !== annotationKind
      ? resolveDrawingShapeFromType(annotationType)
      : templateShape;
  return { annotationKind, referenceShape };
}

// True when `template` may be assigned to `annotation` (pure, no hooks).
// `currentTemplate` is the annotation's own template when known (the
// reference shape falls back to the annotation type without it).
// `ignoreListingRestriction`: skip the « same listing » rule of the current
// template (pickers that do not change the annotation's template, e.g. clone).
export function isTemplateCompatibleWithAnnotation(
  annotation,
  template,
  { variant, currentTemplate = null, ignoreListingRestriction = false } = {}
) {
  if (!annotation || !template) return false;
  // A block instance draws its block: its template is the block's one.
  if (annotation.type === "BLOCK_INSTANCE") return false;
  // `changeTemplateInSameListing` (template advanced setting): the template
  // of its annotations may only be changed within the template's own listing.
  if (
    !ignoreListingRestriction &&
    currentTemplate?.changeTemplateInSameListing &&
    template.listingId !== currentTemplate.listingId
  ) {
    return false;
  }
  const { annotationKind, referenceShape } = getReferenceShape(
    annotation,
    currentTemplate
  );
  const candidateShape = getTemplateShape(template);
  // A template is a style preset: it cannot rebuild the geometry, so a
  // candidate of another geometry family is never offered.
  if (
    annotationKind &&
    getGeometryKindFromShape(candidateShape) !== annotationKind
  ) {
    return false;
  }
  // isMesh3d: the 2D geometry is the plan projection of a stored mesh and
  // must stay a POLYGON — a line / strip model would re-type the row.
  if (annotation?.isMesh3d && getAnnotationType(candidateShape) !== "POLYGON") {
    return false;
  }
  // A mesh cannot be the source of a component (its children are generated
  // on plain 2D rings).
  if (annotation?.isMesh3d && isComponentShape(candidateShape)) return false;
  if (variant === "sameType") {
    // Compared on the shape the ANNOTATIONS carry: a component template is
    // drawn as a POLYLINE / POLYGON row, so a line may become the source of a
    // line component, a surface the source of a surface one — and back.
    const candidateAnnotationShape = getAnnotationDrawingShape(candidateShape);
    // A polyline swept into a surface (extrusion along a line, inline
    // profile) is a mesh for the user: every line AND surface model fits, the
    // row keeps its POLYLINE type (getAnnotationTypeOnTemplateChange).
    if (
      isPolylineSurfaceRow(annotation) &&
      ["POLYLINE", "POLYGON"].includes(candidateAnnotationShape)
    ) {
      return true;
    }
    return (
      getAnnotationDrawingShape(referenceShape) === candidateAnnotationShape
    );
  }
  const currentCategory = resolveShapeCategory(referenceShape);
  const compatibleCategories =
    COMPATIBLE_SHAPE_CATEGORIES[currentCategory] ?? [];
  return compatibleCategories.includes(resolveShapeCategory(candidateShape));
}

// Templates of `annotationTemplates` compatible with `annotation` (pure).
export function getTemplateCandidatesForAnnotation(
  annotation,
  annotationTemplates,
  { variant, ignoreListingRestriction } = {}
) {
  if (!annotation || !annotationTemplates) return [];
  const currentTemplate = annotationTemplates.find(
    (t) => t.id === annotation.annotationTemplateId
  );
  return annotationTemplates.filter((t) =>
    isTemplateCompatibleWithAnnotation(annotation, t, {
      variant,
      currentTemplate,
      ignoreListingRestriction,
    })
  );
}

// `annotationOrAnnotations`: one annotation, or the whole selection. For a
// selection the candidates are the UNION of each annotation's candidates
// (a mixed RULER + COTE selection sees both families); the caller applies
// the chosen template to the compatible rows only
// (isTemplateCompatibleWithAnnotation).
export default function useAnnotationTemplateCandidates(
  annotationOrAnnotations,
  options
) {
  const variant = options?.variant; // sameType
  const filterByListingId = options?.filterByListingId;
  const ignoreListingRestriction = options?.ignoreListingRestriction;

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);

  const annotationTemplates = useAnnotationTemplates({
    filterByListingId,
  });

  const { value: listings } = useListings({
    filterByScopeId: selectedScopeId,
    filterByEntityModelType: "LOCATED_ENTITY",
  });

  const candidates = useMemo(() => {
    if (!annotationTemplates) return annotationTemplates;
    const annotations = Array.isArray(annotationOrAnnotations)
      ? annotationOrAnnotations
      : [annotationOrAnnotations];
    const ids = new Set();
    for (const annotation of annotations) {
      for (const t of getTemplateCandidatesForAnnotation(
        annotation,
        annotationTemplates,
        { variant, ignoreListingRestriction }
      )) {
        ids.add(t.id);
      }
    }
    // Panel order (listing > group > template), so the selector shows each
    // listing and each group once, in the order of the annotations panel.
    return sortAnnotationTemplatesInPanelOrder(
      annotationTemplates.filter((t) => ids.has(t.id)),
      listings
    );
  }, [
    annotationOrAnnotations,
    annotationTemplates,
    listings,
    variant,
    ignoreListingRestriction,
  ]);

  return { candidates, listings };
}
