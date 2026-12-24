import useAnnotationSpriteImage from "../hooks/useAnnotationSpriteImage";

import { Box, Typography, Switch } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import FieldAnnotationHeight from "./FieldAnnotationHeight";

import FieldTextV2 from "Features/form/components/FieldTextV2";
import FieldColorV2 from "Features/form/components/FieldColorV2";
import FieldImageV2 from "Features/form/components/FieldImageV2";
import FieldObject3D from "Features/object3D/components/FieldObject3D";
import FieldSystemListing from "Features/systems/components/FieldSystemListing";
import FieldBlockOfTemplate from "Features/blocks/components/FieldBlockOfTemplate";
import FieldAnnotationTemplateComponentItems from "Features/annotationComponents/components/FieldAnnotationTemplateComponentItems";
import FieldAnnotationTemplatePathArray from "Features/pathArray/components/FieldAnnotationTemplatePathArray";
import FieldAnnotationTemplateBrushHosts from "Features/hostParts/components/FieldAnnotationTemplateBrushHosts";
import FieldIcon from "Features/form/components/FieldIcon";
import FieldAnnotationTemplateFill from "./FieldAnnotationTemplateFill";
import FieldAnnotationTemplatePoint from "./FieldAnnotationTemplatePoint";
import FieldAnnotationTemplateRectangleSize from "./FieldAnnotationTemplateRectangleSize";
import FieldAnnotationTemplateStroke from "./FieldAnnotationTemplateStroke";
import FieldAnnotationTemplateStrokeWidth from "./FieldAnnotationTemplateStrokeWidth";
import FieldAnnotationTemplateRender3d from "./FieldAnnotationTemplateRender3d";
import FieldAnnotationTemplateColor2D from "./FieldAnnotationTemplateColor2D";
import FieldOpacityInline from "./FieldOpacityInline";
import FieldAnnotationTemplateLegend from "./FieldAnnotationTemplateLegend";
import FieldAnnotationTemplateDescription from "./FieldAnnotationTemplateDescription";
import FieldAnnotationTemplateNaming from "./FieldAnnotationTemplateNaming";
import FieldAnnotationTemplateLabel from "./FieldAnnotationTemplateLabel";
import FieldAnnotationTemplateSlope from "./FieldAnnotationTemplateSlope";
import FieldAnnotationTemplateLabelSize from "./FieldAnnotationTemplateLabelSize";
import FieldAnnotationTemplateOffsetLine from "./FieldAnnotationTemplateOffsetLine";
import FieldAnnotationTemplateBorder from "./FieldAnnotationTemplateBorder";
import { BORDER_DRAWING_SHAPES } from "../utils/getAnnotationBorderConfig";
import FieldAnnotationTemplateBand from "./FieldAnnotationTemplateBand";
import { BAND_DRAWING_SHAPES } from "../utils/getAnnotationBandConfig";
import FieldAnnotationTemplateTermination from "./FieldAnnotationTemplateTermination";
import { TERMINATION_DRAWING_SHAPES } from "../utils/getAnnotationTerminationConfig";
import FieldAnnotationTemplateSvgContent from "./FieldAnnotationTemplateSvgContent";
import { SVG_ICON_DRAWING_SHAPES } from "../utils/getAnnotationSvgIcon";
import FieldAnnotationTemplateDetailSize from "./FieldAnnotationTemplateDetailSize";
import FieldAnnotationTemplateDrawingShape from "./FieldAnnotationTemplateDrawingShape";
import FieldAnnotationTemplateDefaultTool from "./FieldAnnotationTemplateDefaultTool";
import FieldAnnotationTemplateCote from "./FieldAnnotationTemplateCote";
import FieldAnnotationTemplateFreeText from "./FieldAnnotationTemplateFreeText";
import FieldAnnotationTemplateTextContent from "Features/drawnTitleBlocks/components/FieldAnnotationTemplateTextContent";
import FieldAnnotationTemplateTable from "Features/tableAnnotations/components/FieldAnnotationTemplateTable";
import FieldAnnotationTemplateLinearLayout from "./FieldAnnotationTemplateLinearLayout";
import FieldAnnotationTemplateArrows from "./FieldAnnotationTemplateArrows";
import FieldAnnotationTemplateOpening from "./FieldAnnotationTemplateOpening";
import FieldQty from "Features/form/components/FieldQty";
import FieldCheck from "Features/form/components/FieldCheck";
import FieldMappingCategories from "./FieldMappingCategories";
import FieldProcedure from "./FieldProcedure";
import OverrideToggle from "./OverrideToggle";

import { Circle, Square, SquareRounded } from "@mui/icons-material";

import getImageAnnotationPropsFromFileName from "../utils/getImageAnnotationPropsFromFileName";
import {
  getConfigurableProps,
  getDefaultsForShape,
  isPolylineLikeShape,
  resolveDrawingShape,
} from "Features/annotations/constants/drawingShapeConfig";
import {
  COMPONENT_ITEM_TYPE_POLYGON,
  COMPONENT_POLYGON_SHAPE,
} from "Features/annotationComponents/constants/componentConstants";
import { isComponentShape } from "Features/annotationComponents/utils/isComponentTemplate";
import { MATERIAL3D_NONE_KEY } from "Features/photorealRender/utils/material3dPresets";
import { getDrawingToolsByShape } from "Features/mapEditor/constants/drawingTools.jsx";

export default function FormAnnotationTemplateVariantBlock({
  annotationTemplate,
  onChange,
  tab,
  compact = false,
  // ReactNode rendered right under the "Libellé" field (creation dialog:
  // the group picker).
  slotAfterLabel = null,
}) {
  // strings

  const qtyS = "Quantité principale";

  // data

  const spriteImage = useAnnotationSpriteImage();

  // helpers

  const isCreating = !annotationTemplate?.id;
  const drawingShape = resolveDrawingShape(annotationTemplate);
  const configurableProps = getConfigurableProps(drawingShape);

  // Which tab group to render. When `tab` is undefined (form used outside the
  // properties panel), both groups render together as a single column.
  // `compact` (creation dialog) keeps only the essential fields: label, shape,
  // appearance, height (non-POLYGON shapes) and main quantity.
  const showMain = !tab || tab === "MAIN";
  const showAdvanced = !compact && (!tab || tab === "ADVANCED");

  const {
    fillColor,
    fillType = "SOLID",
    fillOpacity = 1,
    fillPattern,
    fillPatternScale,
    strokeColor,
    strokeType = "SOLID",
    strokeOpacity = 1,
    strokeWidth = 2,
    strokeWidthUnit = "PX",
    strokeOffset = null,
    dashLength = null,
    dashGap = null,
    iconKey,
    label,
    labelLegend,
    hiddenInLegend,
    groupLabel,
    description,
    image,
    object3D,
    material3d,
    color3D,
    opacity3D,
    color2DEnabled,
    color2D,
    meterByPx,
    variant,
    size,
    sizeUnit,
    mainQtyKey,
    defaultTool,
    overrideFields,
  } = annotationTemplate ?? {};

  // derived values for field components

  const fill = {
    fillColor,
    fillType,
    fillOpacity,
    fillPattern,
    fillPatternScale,
  };
  // Stroke STYLE ("Contour") — the width has its own row + lock below.
  // strokeWidthUnit is passed read-only to label the dash band inputs.
  const stroke = {
    strokeColor,
    strokeType,
    strokeOpacity,
    strokeWidthUnit,
    strokeOffset: strokeOffset === 0 ? true : false,
    dashLength,
    dashGap,
  };
  const strokeWidthValue = { strokeWidth, strokeWidthUnit };
  const point = { fillColor, variant, size, sizeUnit };

  const pointVariants = [
    { key: "SQUARE", icon: <Square fontSize="small" />, label: "Carré" },
    {
      key: "ROUNDED_SQUARE",
      icon: <SquareRounded fontSize="small" />,
      label: "Carré arrondi",
    },
    { key: "CIRCLE", icon: <Circle fontSize="small" />, label: "Cercle" },
  ];

  // helpers — which field groups to show based on configurable props

  // The « Pinceau » converts / paints existing annotations: a row click must
  // draw, so it is never a template's default tool.
  const shapeTools = getDrawingToolsByShape(drawingShape).filter(
    (tool) => !tool.neverDefaultTool
  );
  const toolOptions = shapeTools.map(({ key, label, Icon }) => ({
    key,
    label,
    icon: <Icon fontSize="small" />,
  }));
  const hasTools = shapeTools.length > 1;

  const hasFill =
    configurableProps.includes("fillColor") ||
    configurableProps.includes("fillOpacity") ||
    configurableProps.includes("fillType");
  const hasStroke = configurableProps.includes("strokeColor");
  const hasStrokeWidth = configurableProps.includes("strokeWidth");
  const hasIcon = configurableProps.includes("iconKey");
  const hasHeight = configurableProps.includes("height");
  const hasWidth = configurableProps.includes("width");
  const hasOpeningType = configurableProps.includes("openingType");
  const hasImage = configurableProps.includes("image");
  const hasObject3D = configurableProps.includes("object3D");
  const hasMeterByPx = configurableProps.includes("meterByPx");
  const hasCoteProps = configurableProps.includes("unit");
  const hasLinearLayout = configurableProps.includes("densityMode");
  // fontFamily is unique to FREE_TEXT.
  const hasFreeText = configurableProps.includes("fontFamily");
  const hasArrows = configurableProps.includes("arrowStep");
  const hasHideSlope = configurableProps.includes("hideSlope");
  // Label leader stub: every shape with a label chip (sub-label or standalone
  // LABEL). Shape-gated on purpose (not via configurableProps) so the template
  // value stays a read-time default instead of being seeded at creation.
  const hasLabelStub = ![
    "COTE",
    "RULER",
    "TEXT",
    "FREE_TEXT",
    "TABLE",
    "DETAIL",
    "IMAGE",
    "OBJECT_3D",
    "REVOLUTION_AXIS",
    "REVOLUTION_AXIS_PLACEMENT",
    "BASE_MAP_LINK",
  ].includes(drawingShape);
  // Annotation naming (prefix + number): not for the shapes whose label is
  // owned by another mechanism (see isAutoNumberExempt in useCreateAnnotation).
  const hasNaming = ![
    "DETAIL",
    "REVOLUTION_AXIS",
    "REVOLUTION_AXIS_PLACEMENT",
    "BASE_MAP_LINK",
  ].includes(drawingShape);
  const hasMaterial3d = configurableProps.includes("material3d");
  const hasRender3d =
    configurableProps.includes("color3D") ||
    configurableProps.includes("opacity3D") ||
    hasMaterial3d;

  // Fallback 2D color/opacity shown as the inherited placeholder in the
  // "Rendu 3D" section (fill-driven for POLYGON, stroke-driven for POLYLINE).
  const render3dFallbackColor = hasFill
    ? fillColor || strokeColor || "#cccccc"
    : strokeColor || fillColor || "#cccccc";
  const render3dFallbackOpacity = hasFill ? fillOpacity : strokeOpacity;

  // For simple shapes (MARKER, LABEL, TEXT, POINT), show a simple color field
  // For complex shapes (POLYLINE, POLYGON), show full fill/stroke fields
  const useSimpleFillColor =
    hasFill && !configurableProps.includes("fillOpacity");

  // handlers

  function handleDrawingShapeChange(newDrawingShape) {
    const defaults = getDefaultsForShape(newDrawingShape);
    // the default tool only follows when the new shape offers it too
    const keepsDefaultTool = getDrawingToolsByShape(newDrawingShape).some(
      (tool) => tool.key === annotationTemplate?.defaultTool
    );
    onChange({
      ...annotationTemplate,
      drawingShape: newDrawingShape,
      ...defaults,
      ...(keepsDefaultTool ? {} : { defaultTool: null }),
    });
  }

  function handleSystemListingChange(systemListingId) {
    onChange({ ...annotationTemplate, systemListingId });
  }

  // BLOCK: picking an existing block names a still unnamed template after it.
  function handleBlockChange(blockId, block) {
    onChange({
      ...annotationTemplate,
      blockId,
      ...(block?.label && !annotationTemplate?.label?.trim()
        ? { label: block.label }
        : {}),
    });
  }

  // « Composant » drawn as a line ↔ as a surface: the surface templates it
  // includes only make sense for a surface.
  function handleComponentShapeChange(newDrawingShape) {
    const componentItems = annotationTemplate?.componentItems;
    onChange({
      ...annotationTemplate,
      drawingShape: newDrawingShape,
      ...getDefaultsForShape(newDrawingShape),
      ...(Array.isArray(componentItems)
        ? {
            componentItems: componentItems.filter(
              (item) =>
                newDrawingShape === COMPONENT_POLYGON_SHAPE ||
                item?.type !== COMPONENT_ITEM_TYPE_POLYGON
            ),
          }
        : {}),
    });
  }

  function handleComponentItemsChange(componentItems) {
    onChange({ ...annotationTemplate, componentItems });
  }

  function handleComponentDetectSurfacesWithSourceChange(
    componentDetectSurfacesWithSource
  ) {
    onChange({ ...annotationTemplate, componentDetectSurfacesWithSource });
  }

  function handlePathArrayChange(pathArray) {
    onChange({ ...annotationTemplate, pathArray });
  }

  function handleFillColorChange(fillColor) {
    onChange({ ...annotationTemplate, fillColor });
  }

  function handleIconKeyChange(iconKey) {
    onChange({ ...annotationTemplate, iconKey });
  }

  function handleLabelChange(label) {
    onChange({ ...annotationTemplate, label });
  }

  function handleLabelLegendChange(labelLegend) {
    onChange({ ...annotationTemplate, labelLegend });
  }

  function handleHiddenInLegendChange(hiddenInLegend) {
    onChange({ ...annotationTemplate, hiddenInLegend });
  }

  function handleGroupLabelChange(groupLabel) {
    onChange({ ...annotationTemplate, groupLabel });
  }

  function handleDescriptionChange(description) {
    onChange({ ...annotationTemplate, description });
  }

  function handleHeightChange(height) {
    onChange({ ...annotationTemplate, height });
  }

  // RECTANGLE: Lx / Ly are always stored in metres.
  function handleRectangleSizeChange(size) {
    onChange({ ...annotationTemplate, size, sizeUnit: "M" });
  }

  function handleWidthChange(width) {
    onChange({ ...annotationTemplate, width });
  }

  function handleImageChange(image) {
    // Cleared image (delete button): the template keeps no default image.
    if (!image) {
      onChange({ ...annotationTemplate, image: null });
      return;
    }
    const { label, meterByPx } = getImageAnnotationPropsFromFileName(
      image.fileName
    );
    const newAnnotationTemplate = { ...annotationTemplate, image };
    if (!newAnnotationTemplate.label && label)
      newAnnotationTemplate.label = label;
    if (!newAnnotationTemplate.meterByPx && meterByPx)
      newAnnotationTemplate.meterByPx = meterByPx;
    onChange(newAnnotationTemplate);
  }

  function handleObject3DChange(object3D) {
    onChange({ ...annotationTemplate, object3D });
  }

  function handleColor2DChange(color2DProps) {
    onChange({ ...annotationTemplate, ...color2DProps });
  }

  function handleMeterByPxChange(meterByPx) {
    onChange({ ...annotationTemplate, meterByPx });
  }

  function handleFillChange(fill) {
    onChange({ ...annotationTemplate, ...fill });
  }

  function handleStrokeChange(stroke) {
    onChange({ ...annotationTemplate, ...stroke });
  }

  function handleStrokeWidthChange(strokeWidth) {
    onChange({ ...annotationTemplate, ...strokeWidth });
  }

  function handlePointChange(point) {
    onChange({ ...annotationTemplate, ...point });
  }

  function handleDefaultToolChange(defaultTool) {
    onChange({ ...annotationTemplate, defaultTool });
  }

  function handleMainQtyKeyChange(mainQtyKey) {
    onChange({ ...annotationTemplate, mainQtyKey });
  }

  function handleIsProfileChange(isProfile) {
    onChange({ ...annotationTemplate, isProfile });
  }

  // « Soustraire au contact »: the annotations of the template are
  // automatically subtracted from the annotations they touch in 3D.
  function handleSubtractOnContactChange(subtractOnContact) {
    onChange({ ...annotationTemplate, subtractOnContact });
  }

  // « Changement de gabarit : même bibliothèque »: the template of the
  // annotations may only be changed for a template of the same listing
  // (default: any active listing of the scope).
  function handleChangeTemplateInSameListingChange(
    changeTemplateInSameListing
  ) {
    onChange({ ...annotationTemplate, changeTemplateInSameListing });
  }

  // IMAGE: « Objet 2D » — a scaled symbol rather than a photo (fixed size,
  // no scale / change-image buttons, ignored by the Photos panel).
  function handleIsObject2DChange(isObject2D) {
    onChange({ ...annotationTemplate, isObject2D });
  }

  // POLYGON: enables the "Calepinage" feature (layout lines on the drawn
  // polygons + the "C" main quantity). Off = nothing layout-related shown.
  function handleDeltaOffsetZ3dChange(deltaOffsetZ3d) {
    onChange({ ...annotationTemplate, deltaOffsetZ3d });
  }

  function handleHasLayoutLinesChange(hasLayoutLines) {
    onChange({ ...annotationTemplate, hasLayoutLines });
  }

  function handleIsExtChange(isExt) {
    onChange({ ...annotationTemplate, isExt });
  }

  function handleOverrideFieldsChange(newOverrideFields) {
    onChange({ ...annotationTemplate, overrideFields: newOverrideFields });
  }

  function handleShowIn3dChange(showIn3d) {
    onChange({ ...annotationTemplate, showIn3d });
  }

  function handleMaterial3dChange(key) {
    onChange({
      ...annotationTemplate,
      material3d: key === MATERIAL3D_NONE_KEY ? null : key,
    });
  }

  function handleColor3DChange(color3D) {
    onChange({ ...annotationTemplate, color3D });
  }

  function handleOpacity3DChange(opacity3D) {
    onChange({ ...annotationTemplate, opacity3D });
  }

  // Back to "3D inherits the 2D rendering": null IS the meaningful value here
  // (see getAnnotationPropsFromAnnotationTemplateProps), never delete the keys.
  function handleRender3dReset() {
    onChange({
      ...annotationTemplate,
      color3D: null,
      opacity3D: null,
      material3d: null,
    });
  }

  function handleToggleOverride(field) {
    const current = Array.isArray(overrideFields) ? [...overrideFields] : [];
    const index = current.indexOf(field);
    if (index >= 0) {
      current.splice(index, 1);
    } else {
      current.push(field);
    }
    handleOverrideFieldsChange(current);
  }

  // render

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 1,
        width: 1,
        p: 1,
      }}
    >
      {/* ---- Tab 1 : Principal ---- */}
      {showMain && (
        <>
          <FieldTextV2
            label="Libellé"
            value={label}
            onChange={handleLabelChange}
            options={{
              fullWidth: true,
              placeholder: "Libellé",
              showAsField: true,
              changeOnBlur: true,
            }}
          />
          {slotAfterLabel}

          <FieldAnnotationTemplateDrawingShape
            value={drawingShape}
            onChange={handleDrawingShapeChange}
          />

          {/* Appearance — fill / stroke / simple color / icon / point / image /
              3D object (mutually exclusive per shape) */}

          {/* Simple fill color (MARKER, LABEL, TEXT) — FREE_TEXT's colors are
              all grouped in its own field below. */}
          {useSimpleFillColor && drawingShape !== "POINT" && !hasFreeText && (
            <FieldColorV2
              label="Couleur"
              value={fillColor}
              onChange={handleFillColorChange}
              options={{ showAsSection: true }}
              endAction={
                <OverrideToggle
                  field="fillColor"
                  overrideFields={overrideFields}
                  onToggle={handleToggleOverride}
                />
              }
            />
          )}

          {/* Standalone LABEL "Taille fixe" (FREE_TEXT display rules). Shape-
              gated like the leader stub: a read-time template default, not
              seeded at creation. */}
          {drawingShape === "LABEL" && (
            <FieldAnnotationTemplateLabelSize
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* DETAIL bubble text size (page points of the print zone). Shape-
              gated like the LABEL size: a read-time template default, not
              seeded at creation. */}
          {drawingShape === "DETAIL" && (
            <FieldAnnotationTemplateDetailSize
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* Full fill controls (POLYGON) */}
          {hasFill && !useSimpleFillColor && (
            <FieldAnnotationTemplateFill
              value={fill}
              onChange={handleFillChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* "Bordure" (POLYGON / RECTANGLE): contour colour + width, right
              below the fill. Read-time template default. */}
          {BORDER_DRAWING_SHAPES.includes(drawingShape) && (
            <FieldAnnotationTemplateBorder
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* Stroke controls (POLYLINE) */}
          {hasStroke && (
            <FieldAnnotationTemplateStroke
              value={stroke}
              onChange={handleStrokeChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
              withDashOptions={isPolylineLikeShape(drawingShape)}
            />
          )}

          {/* Stroke width (POLYLINE, OPENING, COTE…) — own row so its lock is
              independent of the Contour style lock (unlocked by default) */}
          {hasStrokeWidth && (
            <FieldAnnotationTemplateStrokeWidth
              value={strokeWidthValue}
              onChange={handleStrokeWidthChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* "Bande" (POLYLINE templates, applies to their STRIP rows):
              support symbol style + outward side. Read-time template
              default. */}
          {BAND_DRAWING_SHAPES.includes(drawingShape) && (
            <FieldAnnotationTemplateBand
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* Icon selector (MARKER) */}
          {hasIcon && (
            <FieldIcon
              label="Icône"
              value={iconKey}
              onChange={handleIconKeyChange}
              spriteImage={spriteImage}
              options={{ iconColor: fillColor, showAsSection: true }}
              endAction={
                <OverrideToggle
                  field="iconKey"
                  overrideFields={overrideFields}
                  onToggle={handleToggleOverride}
                />
              }
            />
          )}

          {/* Point properties — color, variant, size grouped in one section (POINT) */}
          {drawingShape === "POINT" && (
            <FieldAnnotationTemplatePoint
              value={point}
              onChange={handlePointChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
              variantOptions={pointVariants}
            />
          )}

          {/* "Contenu SVG" (POINT): pictogram centred in the circle / square.
              Template-owned, shown in the creation dialog too. */}
          {SVG_ICON_DRAWING_SHAPES.includes(drawingShape) && (
            <FieldAnnotationTemplateSvgContent
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* "Terminaison" (POINT): end-support symbol instead of the dot.
              Read-time template default. */}
          {TERMINATION_DRAWING_SHAPES.includes(drawingShape) && (
            <FieldAnnotationTemplateTermination
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* Rectangle dimensions (RECTANGLE) — Lx / Ly, one padlock for both */}
          {drawingShape === "RECTANGLE" && (
            <FieldAnnotationTemplateRectangleSize
              templateId={annotationTemplate?.id}
              size={size}
              onChange={handleRectangleSizeChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* Image fields (IMAGE) */}
          {hasImage && (
            <Box sx={{ width: 1 }}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  width: 1,
                }}
              >
                <Box sx={{ flex: 1, minWidth: 0, p: 1 }}>
                  <FieldTextV2
                    value={label}
                    onChange={handleLabelChange}
                    options={{
                      fullWidth: true,
                      placeholder: "Libellé",
                      changeOnBlur: true,
                    }}
                  />
                </Box>
                {hasMeterByPx && (
                  <Box sx={{ width: "130px", minWidth: 0, p: 1 }}>
                    <FieldTextV2
                      value={meterByPx}
                      onChange={handleMeterByPxChange}
                      options={{
                        fullWidth: true,
                        placeholder: "Echelle m/px",
                        isNumber: true,
                        changeOnBlur: true,
                      }}
                    />
                  </Box>
                )}
              </Box>
              <FieldImageV2
                label="Image par défaut (optionnel)"
                value={image}
                onChange={handleImageChange}
              />
              <FieldCheck
                label="Objet 2D"
                value={Boolean(annotationTemplate?.isObject2D)}
                onChange={handleIsObject2DChange}
                options={{ type: "switch", showAsField: true }}
              />
            </Box>
          )}

          {/* System fields (SYSTEM): the system listing + an illustration */}
          {drawingShape === "SYSTEM" && (
            <Box sx={{ width: 1 }}>
              <FieldSystemListing
                value={annotationTemplate?.systemListingId}
                onChange={handleSystemListingChange}
                hostListingId={annotationTemplate?.listingId}
              />
              <FieldImageV2
                label="Illustration (optionnel)"
                value={image}
                onChange={handleImageChange}
              />
            </Box>
          )}

          {/* Block field (BLOCK): the block the template points to */}
          {drawingShape === "BLOCK" && (
            <Box sx={{ width: 1 }}>
              <FieldBlockOfTemplate
                value={annotationTemplate?.blockId}
                onChange={handleBlockChange}
              />
            </Box>
          )}

          {/* Component items (COMPONENT): the templates it generates */}
          {isComponentShape(drawingShape) && (
            <Box sx={{ width: 1 }}>
              <FieldAnnotationTemplateComponentItems
                value={annotationTemplate?.componentItems}
                onChange={handleComponentItemsChange}
                shape={drawingShape}
                onShapeChange={handleComponentShapeChange}
                detectSurfacesWithSource={
                  annotationTemplate?.componentDetectSurfacesWithSource
                }
                onDetectSurfacesWithSourceChange={
                  handleComponentDetectSurfacesWithSourceChange
                }
                annotationTemplateId={annotationTemplate?.id}
                listingId={annotationTemplate?.listingId}
              />
            </Box>
          )}

          {/* Object 3D field (OBJECT_3D) */}
          {hasObject3D && (
            <FieldObject3D
              value={object3D}
              onChange={handleObject3DChange}
              objectName={annotationTemplate?.label}
            />
          )}

          {/* OBJECT_3D « Représentation 2D »: flat color over the top view */}
          {hasObject3D && (
            <FieldAnnotationTemplateColor2D
              enabled={color2DEnabled}
              color={color2D}
              onChange={handleColor2DChange}
            />
          )}

          {/* OBJECT_3D « Opacité »: global opacity of the model in 3D
              (template.opacity3D; an annotation can override it). */}
          {hasObject3D && (
            <FieldOpacityInline
              value={opacity3D ?? 1}
              onChange={handleOpacity3DChange}
            />
          )}

          {/* Extérieur.
              POLYGON is included because its STRIP tools also produce strip
              annotations, which can act as exterior-side guides. */}
          {!compact &&
            ["POLYLINE", "STRIP", "POLYGON"].includes(drawingShape) && (
              <WhiteSectionGeneric>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: "bold", flex: 1 }}
                  >
                    Extérieur
                  </Typography>
                  <Switch
                    size="small"
                    checked={Boolean(annotationTemplate?.isExt)}
                    onChange={(e) => handleIsExtChange(e.target.checked)}
                  />
                  <OverrideToggle
                    field="isExt"
                    overrideFields={overrideFields}
                    onToggle={handleToggleOverride}
                  />
                </Box>
              </WhiteSectionGeneric>
            )}

          {/* Opening type (OPENING) — none / door / window symbol */}
          {hasOpeningType && (
            <FieldAnnotationTemplateOpening
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onToggleOverride={handleToggleOverride}
            />
          )}

          {/* Width (OPENING) — opening width along the wall */}
          {!compact && hasWidth && (
            <WhiteSectionGeneric>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: "bold", flex: 1 }}
                >
                  Largeur
                </Typography>
                <FieldAnnotationHeight
                  annotation={annotationTemplate}
                  field="width"
                  label=""
                  onChange={(updated) => handleWidthChange(updated.width)}
                />
                <OverrideToggle
                  field="width"
                  overrideFields={overrideFields}
                  onToggle={handleToggleOverride}
                />
              </Box>
            </WhiteSectionGeneric>
          )}

          {/* Height / thickness (POLYLINE, POINT, POLYGON).
              In compact mode, only the "Hauteur" variant is kept — the POLYGON
              "Epaisseur" is an advanced setting. */}
          {hasHeight && !(compact && drawingShape === "POLYGON") && (
            <WhiteSectionGeneric>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: "bold", flex: 1 }}
                >
                  {drawingShape === "POLYGON" ? "Epaisseur" : "Hauteur"}
                </Typography>
                <FieldAnnotationHeight
                  annotation={annotationTemplate}
                  label=""
                  onChange={(updated) => handleHeightChange(updated.height)}
                />
                <OverrideToggle
                  field="height"
                  overrideFields={overrideFields}
                  onToggle={handleToggleOverride}
                />
              </Box>
            </WhiteSectionGeneric>
          )}

          {/* Default drawing tool — shown in the creation dialog too (not
              gated by compact). */}
          {hasTools && (
            <FieldAnnotationTemplateDefaultTool
              value={defaultTool}
              onChange={handleDefaultToolChange}
              options={toolOptions}
            />
          )}

          {/* COTE / RULER controls — one line + "..." popover */}
          {hasCoteProps && (
            <FieldAnnotationTemplateCote
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
              showTotalOption={drawingShape === "RULER"}
              showLabelOption={drawingShape === "RULER"}
              showStyleOption={drawingShape === "COTE"}
            />
          )}

          {/* COTE / RULER — 3D visibility of the template's annotations.
              Template-owned flag (no padlock, not seeded on rows), shown in
              the creation dialog too (not gated by compact). */}
          {["COTE", "RULER"].includes(drawingShape) && (
            <FieldCheck
              label="Afficher en 3D"
              value={Boolean(annotationTemplate?.showIn3d)}
              onChange={handleShowIn3dChange}
              options={{ type: "switch", showAsField: true }}
            />
          )}

          {/* FREE_TEXT controls — alignment + "..." popover (font, colors,
              background / border / padding / connector) */}
          {hasFreeText && (
            <FieldAnnotationTemplateFreeText
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* FREE_TEXT content (drawn title blocks): free field, computed
              value or referential */}
          {hasFreeText && (
            <FieldAnnotationTemplateTextContent
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* TABLE — the table every annotation of the template starts from
              (columns, header, style, starting rows). */}
          {drawingShape === "TABLE" && (
            <FieldAnnotationTemplateTable
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* LINEAR_LAYOUT controls — density + alignment, one line + "..."
              popover */}
          {hasLinearLayout && (
            <FieldAnnotationTemplateLinearLayout
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* CIRCULATION controls — arrow step + directions */}
          {hasArrows && (
            <FieldAnnotationTemplateArrows
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* RULER is a measurement object and FREE_TEXT a pure text box:
              they produce no quantities, so the main-quantity selector would
              be misleading. */}
          {drawingShape !== "RULER" &&
            drawingShape !== "FREE_TEXT" &&
            drawingShape !== "TABLE" &&
            drawingShape !== "BLOCK" && (
              <FieldQty
                value={mainQtyKey}
                onChange={handleMainQtyKeyChange}
                label={qtyS}
                drawingShape={drawingShape}
                withLayoutLength={Boolean(annotationTemplate?.hasLayoutLines)}
              />
            )}
        </>
      )}

      {/* ---- Tab 2 : Avancé ---- */}
      {showAdvanced && (
        <>
          {!isCreating && (
            <FieldAnnotationTemplateLegend
              labelLegend={labelLegend}
              hiddenInLegend={hiddenInLegend}
              groupLabel={groupLabel}
              onLabelLegendChange={handleLabelLegendChange}
              onHiddenInLegendChange={handleHiddenInLegendChange}
              onGroupLabelChange={handleGroupLabelChange}
            />
          )}

          {/* Free-text description: context for the AI assistant */}
          {!isCreating && (
            <FieldAnnotationTemplateDescription
              description={description}
              onDescriptionChange={handleDescriptionChange}
            />
          )}

          {/* Default name of the created annotations: prefix + number */}
          {!isCreating && hasNaming && (
            <FieldAnnotationTemplateNaming
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* Label leader stub ("déport horizontal") */}
          {hasLabelStub && (
            <FieldAnnotationTemplateLabel
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
              // Standalone LABEL: size mode owned by
              // FieldAnnotationTemplateLabelSize (isFixedSize).
              isSubLabel={drawingShape !== "LABEL"}
            />
          )}

          {/* "Ligne de déport": line drawn parallel to the annotation's main
              line. Read-time template default, not seeded at creation. */}
          {["POLYLINE", "POLYGON"].includes(drawingShape) && (
            <FieldAnnotationTemplateOffsetLine
              annotationTemplate={annotationTemplate}
              onChange={onChange}
              overrideFields={overrideFields}
              onOverrideFieldsChange={handleOverrideFieldsChange}
            />
          )}

          {/* 2D brush « Partie »: templates of the only hosts it may paint */}
          {!isCreating && ["POLYLINE", "POLYGON"].includes(drawingShape) && (
            <FieldAnnotationTemplateBrushHosts
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* Slope indicator « Pente » (POLYGON): visibility + font size */}
          {hasHideSlope && drawingShape === "POLYGON" && (
            <FieldAnnotationTemplateSlope
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* Layout lines feature toggle (POLYGON) */}
          {drawingShape === "POLYGON" && (
            <FieldCheck
              label="Calepinage"
              value={Boolean(annotationTemplate?.hasLayoutLines)}
              onChange={handleHasLayoutLinesChange}
              options={{ type: "switch", showAsField: true }}
            />
          )}

          {/* Delta offset 3D (POLYGON) — render-only lift added to offsetZ in
              3D so two superposed floors do not z-fight. Template-owned, no
              padlock: never copied onto the annotations. */}
          {drawingShape === "POLYGON" && (
            <WhiteSectionGeneric>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: "bold", flex: 1 }}
                >
                  Delta offset 3D
                </Typography>
                <FieldAnnotationHeight
                  annotation={annotationTemplate}
                  field="deltaOffsetZ3d"
                  label=""
                  onChange={(updated) =>
                    handleDeltaOffsetZ3dChange(updated.deltaOffsetZ3d)
                  }
                />
              </Box>
            </WhiteSectionGeneric>
          )}

          {/* 3D-only color / opacity overrides + material preset */}
          {hasRender3d && (
            <FieldAnnotationTemplateRender3d
              color3D={color3D}
              opacity3D={opacity3D}
              material3d={material3d}
              fallbackColor={render3dFallbackColor}
              fallbackOpacity={render3dFallbackOpacity}
              hasMaterial3d={hasMaterial3d}
              onColor3DChange={handleColor3DChange}
              onOpacity3DChange={handleOpacity3DChange}
              onMaterial3dChange={handleMaterial3dChange}
              onReset={handleRender3dReset}
            />
          )}

          {!isCreating && (
            <FieldMappingCategories
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {!isCreating && (
            <FieldProcedure
              annotationTemplate={annotationTemplate}
              onChange={onChange}
            />
          )}

          {/* Path array default (« Calepinage ») of the lines of the template */}
          {drawingShape === "POLYLINE" && (
            <Box sx={{ width: 1 }}>
              <FieldAnnotationTemplatePathArray
                value={annotationTemplate?.pathArray}
                onChange={handlePathArrayChange}
                annotationTemplateId={annotationTemplate?.id}
              />
            </Box>
          )}

          {drawingShape === "POLYLINE" && (
            <FieldCheck
              label="Profil"
              value={Boolean(annotationTemplate?.isProfile)}
              onChange={handleIsProfileChange}
              options={{ type: "switch", showAsField: true }}
            />
          )}

          {["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"].includes(
            drawingShape
          ) && (
            <FieldCheck
              label="Soustraire au contact"
              value={Boolean(annotationTemplate?.subtractOnContact)}
              onChange={handleSubtractOnContactChange}
              options={{ type: "switch", showAsField: true }}
            />
          )}

          {!isCreating && (
            <FieldCheck
              label="Changement de gabarit : même bibliothèque"
              value={Boolean(annotationTemplate?.changeTemplateInSameListing)}
              onChange={handleChangeTemplateInSameListingChange}
              options={{ type: "switch", showAsField: true }}
            />
          )}
        </>
      )}
    </Box>
  );
}
