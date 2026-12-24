import getImageRefFromEntityImage from "Features/imageAnnotations/utils/getImageRefFromEntityImage";
import {
  getConfigurableProps,
  resolveDrawingShape,
} from "Features/annotations/constants/drawingShapeConfig";

// The colour channel a template's shape actually exposes in its form:
// "FILL" (POLYGON, DISC, MARKER, … — only « Remplissage »), "STROKE"
// (POLYLINE, CIRCULATION, … — only « Contour ») or null when the shape
// edits both / neither. Read by getAnnotationPropsFromAnnotationTemplateProps
// to mirror that channel onto the other one when the annotation's type is
// driven by the other channel (a vertical face drawn in 3D from a POLYGON
// template is a POLYLINE, read through strokeColor everywhere).
export function getTemplateColorChannel(annotationTemplate) {
  const configurableProps = getConfigurableProps(
    resolveDrawingShape(annotationTemplate)
  );
  const hasFill = configurableProps.includes("fillColor");
  const hasStroke = configurableProps.includes("strokeColor");
  if (hasFill && !hasStroke) return "FILL";
  if (hasStroke && !hasFill) return "STROKE";
  return null;
}

export default function getAnnotationTemplateProps(annotationTemplate) {
  if (!annotationTemplate) return {};

  //const props = { ...annotationTemplate };
  //delete props.id;

  const props = {
    type: annotationTemplate?.type,

    // Persistent reference only (hydrated templates carry the db.files row).
    image: getImageRefFromEntityImage(annotationTemplate?.image) ?? undefined,
    label: annotationTemplate?.label,
    labelLegend: annotationTemplate?.labelLegend,
    groupLabel: annotationTemplate?.groupLabel,
    meterByPx: annotationTemplate?.meterByPx,

    fillColor: annotationTemplate?.fillColor,
    fillType: annotationTemplate?.fillType,
    fillOpacity: annotationTemplate?.fillOpacity,
    // « Motif » (fillType PATTERN): embedded pattern + its scale. They follow
    // the fillType padlock (getAnnotationPropsFromAnnotationTemplateProps).
    fillPattern: annotationTemplate?.fillPattern,
    fillPatternScale: annotationTemplate?.fillPatternScale,

    strokeColor: annotationTemplate?.strokeColor,
    strokeType: annotationTemplate?.strokeType,
    strokeOpacity: annotationTemplate?.strokeOpacity,
    strokeWidth: annotationTemplate?.strokeWidth,
    strokeWidthUnit: annotationTemplate?.strokeWidthUnit,
    dashLength: annotationTemplate?.dashLength,
    dashGap: annotationTemplate?.dashGap,
    //strokeOffset: annotationTemplate?.strokeOffset,

    opacity: annotationTemplate?.opacity,

    size: annotationTemplate?.size,
    sizeUnit: annotationTemplate?.sizeUnit,

    variant: annotationTemplate?.variant,

    cutHost: annotationTemplate?.cutHost,

    iconKey: annotationTemplate?.iconKey,

    hidden: annotationTemplate?.hidden,
    hiddenInLegend: annotationTemplate?.hiddenInLegend,

    hideSlope: annotationTemplate?.hideSlope,
    slopeFontSize: annotationTemplate?.slopeFontSize,

    // « Profil » template: its annotations are profile drawings (base point
    // marker in 2D, dropped from the 3D scene). Merged as an effective flag
    // (annotation.isProfile || template.isProfile), never written back.
    isProfile: annotationTemplate?.isProfile,

    // « Soustraire au contact » template: its annotations are automatically
    // subtracted from the annotations they touch in 3D. Effective flag
    // (annotation.subtractOnContact || template.subtractOnContact), never
    // written back — see syncSubtractOnContactService.
    subtractOnContact: annotationTemplate?.subtractOnContact,

    // « Objet 2D » IMAGE template: its annotations are scaled symbols, not
    // photos (fixed size, no overlay buttons, ignored by the Photos panel).
    // Effective flag derived from the template, never written back.
    isObject2D: annotationTemplate?.isObject2D,

    // 3D-only vertical delta added to offsetZ at render time (POLYGON);
    // template-owned, never copied onto the annotation's offsetZ.
    deltaOffsetZ3d: annotationTemplate?.deltaOffsetZ3d,

    color3D: annotationTemplate?.color3D,
    opacity3D: annotationTemplate?.opacity3D,

    // OBJECT_3D « Représentation 2D »: flat color painted over the top view.
    color2DEnabled: annotationTemplate?.color2DEnabled,
    color2D: annotationTemplate?.color2D,

    material3d: annotationTemplate?.material3d,

    isExt: annotationTemplate?.isExt,

    height: annotationTemplate?.height,
    offsetZ: annotationTemplate?.offsetZ,

    // OPENING — door / window symbol type. Only applied to annotations when
    // listed in overrideFields (padlock); otherwise seeded at creation.
    openingType: annotationTemplate?.openingType,

    // LINEAR_LAYOUT (calepinage linéaire) — band width + bar distribution.
    // Only applied to annotations when listed in overrideFields (padlock).
    width: annotationTemplate?.width,
    densityMode: annotationTemplate?.densityMode,
    densityValue: annotationTemplate?.densityValue,
    densityUnitLabel: annotationTemplate?.densityUnitLabel,
    layoutAlign: annotationTemplate?.layoutAlign,
    axisPosition: annotationTemplate?.axisPosition,
    textAlign: annotationTemplate?.textAlign,
    hideBandFill: annotationTemplate?.hideBandFill,

    // FREE_TEXT — text box styling (fillColor / fontSize / textAlign above
    // are shared with other shapes). Only applied to annotations when listed
    // in overrideFields (padlock).
    hasBackground: annotationTemplate?.hasBackground,
    pageFormat: annotationTemplate?.pageFormat,
    textColor: annotationTemplate?.textColor,
    borderColor: annotationTemplate?.borderColor,
    fontFamily: annotationTemplate?.fontFamily,
    fontWeight: annotationTemplate?.fontWeight,
    fontItalic: annotationTemplate?.fontItalic,
    fontUnderline: annotationTemplate?.fontUnderline,
    hasBorder: annotationTemplate?.hasBorder,
    hasPadding: annotationTemplate?.hasPadding,
    hasConnector: annotationTemplate?.hasConnector,
    // Text content (Features/drawnTitleBlocks) — textContentType /
    // textContentKey are deliberately NOT projected here: on an annotation
    // they are its own content, winning over the template
    // (getAnnotationTextContent).

    // CIRCULATION — arrows distributed along the line.
    arrowStep: annotationTemplate?.arrowStep,
    arrowRight: annotationTemplate?.arrowRight,
    arrowLeft: annotationTemplate?.arrowLeft,
    arrowLength: annotationTemplate?.arrowLength,
    arrowWidthRatio: annotationTemplate?.arrowWidthRatio,
    arrowOpacity: annotationTemplate?.arrowOpacity,

    // COTE / RULER display settings — only applied to annotations when listed
    // in overrideFields (the lock on the "Cote" line of the template form).
    unit: annotationTemplate?.unit,
    extensionOffset: annotationTemplate?.extensionOffset,
    extensionOffsetUnit: annotationTemplate?.extensionOffsetUnit,
    decimals: annotationTemplate?.decimals,
    fontSize: annotationTemplate?.fontSize,
    showUnitLabel: annotationTemplate?.showUnitLabel,
    showTotalCote: annotationTemplate?.showTotalCote,
    showRulerLabel: annotationTemplate?.showRulerLabel,
    showValueCard: annotationTemplate?.showValueCard,
    coteStyle: annotationTemplate?.coteStyle,

    // Label leader stub ("déport horizontal"). Read-time defaults for the
    // annotations without their own value (not seeded at creation); forced
    // onto every annotation when listed in overrideFields (padlock).
    labelStubLength: annotationTemplate?.labelStubLength,
    labelStubMode: annotationTemplate?.labelStubMode,
    // "Afficher l'étiquette": seeded on the annotation at creation
    // (getNewAnnotationPropsFromAnnotationTemplate), forced onto every
    // annotation when listed in overrideFields (padlock).
    showLabel: annotationTemplate?.showLabel,
    // Label chip text size (page pt), same model.
    labelFontSize: annotationTemplate?.labelFontSize,

    // Standalone LABEL "Taille fixe" (fontSize / pageFormat above are shared
    // with FREE_TEXT / COTE). Same read-time model as the stub.
    isFixedSize: annotationTemplate?.isFixedSize,

    // "Ligne de déport" (getAnnotationOffsetLineConfig): read-time default,
    // forced onto every annotation when listed in overrideFields (padlock).
    offsetLine: annotationTemplate?.offsetLine,

    // "Bordure" of a surface (getAnnotationBorderConfig): same model.
    border: annotationTemplate?.border,
    // STRIP support symbol / POINT "Terminaison" (read-time fallbacks).
    band: annotationTemplate?.band,
    termination: annotationTemplate?.termination,
    // POINT « Contenu SVG » pictogram (getAnnotationSvgIcon): template-owned,
    // always re-derived at read time.
    svgIcon: annotationTemplate?.svgIcon,

    // COMPONENT template (Features/annotationComponents): surface detection
    // reads the drawn line of the component instead of its generated
    // annotations. Effective flag, only `false` is meaningful (default: on).
    componentDetectSurfacesWithSource:
      annotationTemplate?.componentDetectSurfacesWithSource,

    overrideFields: annotationTemplate?.overrideFields,

    // Read-time only (never gated by overrideFields, never copied onto rows).
    colorChannel: getTemplateColorChannel(annotationTemplate),
  };

  return props;
}
