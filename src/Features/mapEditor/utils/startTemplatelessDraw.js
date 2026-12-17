import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setSelectedListingId } from "Features/listings/listingsSlice";
import {
  setEnabledDrawingMode,
  setTemplatelessDrawingShape,
} from "Features/mapEditor/mapEditorSlice";

import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import getImagePickDraftProps from "Features/imageAnnotations/utils/getImagePickDraftProps";
import getLocateBusinessObjectDraftProps from "Features/businessObjects/utils/getLocateBusinessObjectDraftProps";
import { getDrawingToolsByShape } from "Features/mapEditor/constants/drawingTools.jsx";
import { pickDrawingTool } from "Features/mapEditor/utils/filterDrawingToolsForEditor";
import {
  DEFAULT_TEMPLATELESS_DRAWING_SHAPE,
  getTemplatelessDraftKey,
} from "Features/annotations/utils/templatelessAnnotations";

// Annotation types the "Dessin" tool offers in the 3D editor: lines and
// surfaces (face drawing), the two-click cote and the ruler (dimension
// chain), both riding the drawing mode — plus the cut line of the Maillage
// module (DRAW_CUT_LINE command, not a « Dessin » shape: absent from
// TEMPLATELESS_DRAWING_SHAPES, so the pickers never list it).
export const THREED_DRAWING_SHAPES = [
  "POLYLINE",
  "POLYGON",
  "COTE",
  "RULER",
  "CUT_LINE",
];

// Active drawing tool of a templateless shape: last used one → first tool of
// the shape group. The group never offers the tools that need a template
// (« Pinceau »); options.threed: the 3D editor's group.
export function resolveActiveToolForShape(
  drawingShape,
  selectedToolKey,
  { threed = false } = {}
) {
  const tools = getDrawingToolsByShape(drawingShape, {
    editor: threed ? "3D" : "2D",
    templateless: true,
  });
  return pickDrawingTool(tools, [selectedToolKey]);
}

// Default stroke opacity of the lines DRAWN by the user without template
// (« Dessin » commands, pencil, offset): slightly see-through so the base map
// stays readable underneath. The surfaces already default to a 0.8 fill
// (drawingShapeConfig). Generated traces (sections, vectorization) keep 1.
export const TEMPLATELESS_DRAWN_LINE_OPACITY = 0.8;

// options.drawn: the draft is drawn by the user (a « Dessin » command) — its
// line gets TEMPLATELESS_DRAWN_LINE_OPACITY instead of the shape default,
// unless the user picked another opacity in the toolbar (remembered props).
export function getTemplatelessDraft(
  drawingShape,
  rememberedProps,
  { drawn = false } = {}
) {
  const draft = getNewAnnotationPropsFromAnnotationTemplate(
    { drawingShape },
    rememberedProps
  );
  if (
    drawn &&
    draft.drawingShape === "POLYLINE" &&
    rememberedProps?.strokeOpacity === undefined
  ) {
    draft.strokeOpacity = TEMPLATELESS_DRAWN_LINE_OPACITY;
  }
  delete draft.annotationTemplateId;
  delete draft.listingId;
  Object.assign(draft, getImagePickDraftProps(drawingShape, draft));
  draft.isTemplateless = true;
  return draft;
}

// "Dessin" tool (hotkey D): start a draw WITHOUT annotation template nor
// listing. Twin of startDrawFromTemplate, reading the mapEditor state.
//
// options.threed: the tool is started from the 3D editor — only the line,
// surface and cote types make sense there (THREED_DRAWING_SHAPES): another
// remembered type falls back to POLYLINE without being overwritten. The
// draft itself is the same as in 2D.
// options.locate: { businessObjectId, listingId } — locate mode of a
// business-objects module (active object of a located listing): the draft
// keeps `isTemplateless` but carries the business-objects listingId (the
// annotation is written in that listing, « Sans gabarit » row) and the
// LOCATE_BUSINESS_OBJECT interceptor (main annotation of the object).
export default function startTemplatelessDraw(
  dispatch,
  state,
  drawingShape,
  options = {}
) {
  const requested =
    drawingShape ??
    state.mapEditor.templatelessDrawingShape ??
    DEFAULT_TEMPLATELESS_DRAWING_SHAPE;
  const shape =
    options.threed && !THREED_DRAWING_SHAPES.includes(requested)
      ? DEFAULT_TEMPLATELESS_DRAWING_SHAPE
      : requested;
  const key = getTemplatelessDraftKey(shape);
  const activeTool = resolveActiveToolForShape(
    shape,
    state.mapEditor.selectedToolKeyByTemplateId?.[key],
    { threed: Boolean(options.threed) }
  );
  if (!activeTool) return;

  const draft = getTemplatelessDraft(
    shape,
    state.mapEditor.draftPropsByTemplateId?.[key],
    { drawn: true }
  );
  const locate = options.locate;
  if (locate?.businessObjectId && locate?.listingId) {
    draft.listingId = locate.listingId;
    Object.assign(
      draft,
      getLocateBusinessObjectDraftProps(locate.businessObjectId)
    );
    dispatch(setSelectedListingId(locate.listingId));
  }

  // options.remember === false: a shape started from its own command (the
  // cut line) never becomes the « D » hotkey's remembered shape.
  if (shape === requested && options.remember !== false) {
    dispatch(setTemplatelessDrawingShape(shape));
  }
  dispatch(
    setNewAnnotation(
      activeTool.annotationType
        ? { ...draft, type: activeTool.annotationType }
        : draft
    )
  );
  dispatch(setEnabledDrawingMode(activeTool.drawingMode ?? activeTool.key));
}
