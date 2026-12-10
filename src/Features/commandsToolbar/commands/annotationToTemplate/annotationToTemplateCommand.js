import StyleOutlinedIcon from "@mui/icons-material/StyleOutlined";

import { getTemplateDrawingShapeFromAnnotation } from "Features/annotations/utils/getAnnotationTemplateDraftFromAnnotation";

import ButtonAnnotationToTemplate from "./ButtonAnnotationToTemplate";
import { getSingleAnnotationState } from "../../utils/selectionCommandState";

// « Annotation → Modèle »: creates an annotation template from the selected
// annotation. Opens the template creation dialog pre-filled with the
// annotation's props (editable before saving); once created, the annotation
// is attached to the new template. The template lands in the annotation's
// listing, or in the active listing for a templateless annotation.
export default {
  key: "ANNOTATION_TO_TEMPLATE",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Annotation → Modèle",
  Icon: StyleOutlinedIcon,
  Button: ButtonAnnotationToTemplate,
  getState(ctx) {
    const state = getSingleAnnotationState(ctx);
    if (!state.enabled) return state;
    const annotation = ctx.selectedAnnotation;
    if (!getTemplateDrawingShapeFromAnnotation(annotation)) {
      return {
        enabled: false,
        reason: "Indisponible pour ce type d'annotation",
      };
    }
    if (!annotation.listingId && !ctx.selectedListingId) {
      return { enabled: false, reason: "Sélectionnez une liste" };
    }
    return { enabled: true };
  },
};
