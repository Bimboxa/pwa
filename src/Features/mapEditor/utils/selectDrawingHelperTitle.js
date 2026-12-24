import { selectReferencePointPlacementActive } from "Features/referencePoints/utils/referencePointPlacement";
import { selectBaseMapPointHeightPickingActive } from "Features/baseMapPointHeight/utils/baseMapPointHeightPicking";
import { selectIsBlockLocalFramePlacementActive } from "Features/blocks/utils/blockLocalFramePlacement";
import selectTransformToolTitle from "Features/annotationTransform/utils/selectTransformToolTitle";
import { CHANGE_STYLE_MODE } from "Features/commandsToolbar/commands/changeStyle/changeStyleMode";
import { HIDE_ANNOTATION_MODE } from "Features/commandsToolbar/commands/hideAnnotation/hideAnnotationMode";
import { NOMENCLATURE_ITEM_MODE } from "Features/annotationNomenclatures/constants/nomenclatureConstants";
import { COPY_ANNOTATION_STYLE_MODE } from "Features/annotations/constants/copyAnnotationStyleMode";
import { AUTO_LINE_MODE } from "Features/commandsToolbar/commands/autoLine/autoLineMode";
import { AUTO_OUTLINE_MODE } from "Features/commandsToolbar/commands/autoOutline/autoOutlineMode";
import { selectOffsetZoneMoveActive } from "Features/offsetZones/offsetZoneMoveSlice";
import selectActiveMeshHelperTool from "Features/threedMesh/utils/selectActiveMeshHelperTool";
import {
  selectIsCutAngleDrawActive,
  selectIsCutLineDrawActive,
  selectIsCutPlaneDrawActive,
} from "Features/threedDrawing/utils/templateFaceDrawSelectors";
import { selectIsSectionBaseMapPlacementActive } from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import { selectIsBlankBaseMapPlacementActive } from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import { OFFSET_MODE } from "Features/offset/constants/offsetConstants";
import { selectIsRevolveActive } from "Features/threedRevolve/revolveSlice";
import { selectIsRectOpeningActive } from "Features/threedRectOpening/rectOpeningSlice";
import {
  isBaseMapLinkDraft,
  isBaseMapLinkLocateDraft,
} from "Features/baseMapLinks/utils/startBaseMapLinkTools";

// Title of the drawing helper (docked Dessin panel / floating popper) for the
// modes that are not a plain draw: the Extruder / Déplacer / Tourner tools,
// the « Changer de style » / « Masquer l'annotation » modes of the commands
// toolbar, « Ajouter une maille » / « Numéroter » / « Dessiner une ligne de coupe »
// (Maillage module) and the section marks of the Fonds de plan
// module (drawn on a plan / located on a vertical base map), and their
// « + fond de plan » placement — null otherwise
// (the helper keeps its "Mode dessin" title).
export default function selectDrawingHelperTitle(s) {
  // « Ajouter un point de repère » (2D drawing mode / 3D tool mode).
  if (selectReferencePointPlacementActive(s)) return "Point de repère";
  // « Déplacer le repère local » of a block (3D editor).
  if (selectIsBlockLocalFramePlacementActive(s)) return "Repère local du bloc";
  // « Altitude d'un point du fond de plan » (2D drawing mode / 3D tool mode).
  if (selectBaseMapPointHeightPickingActive(s)) return "Altitude d'un point";
  if (selectIsSectionBaseMapPlacementActive(s)) {
    return "Fond de plan de coupe";
  }
  // « Ajouter un fond de plan (page blanche) » (3D editor).
  if (selectIsBlankBaseMapPlacementActive(s)) return "Nouveau fond de plan";
  // « Révolution » command (3D editor).
  if (selectIsRevolveActive(s)) return "Révolution";
  // « Ouverture rectangulaire » command (3D editor).
  if (selectIsRectOpeningActive(s)) return "Ouverture rectangulaire";
  // « Déplacer » on an offset zone (3D editor).
  if (selectOffsetZoneMoveActive(s)) return "Déplacer la zone";
  if (s.mapEditor.enabledDrawingMode === CHANGE_STYLE_MODE) {
    return "Changer de style";
  }
  if (s.mapEditor.enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
    return "Ajouter un item de nomenclature";
  }
  if (s.mapEditor.enabledDrawingMode === HIDE_ANNOTATION_MODE) {
    return "Masquer l'annotation";
  }
  // « Ligne auto » command (2D editor, base map with vectors).
  if (s.mapEditor.enabledDrawingMode === AUTO_LINE_MODE) return "Ligne auto";
  // « Contour auto » command (same conditions).
  if (s.mapEditor.enabledDrawingMode === AUTO_OUTLINE_MODE)
    return "Contour auto";
  // « Offset » command (2D and 3D editors).
  if (s.mapEditor.enabledDrawingMode === OFFSET_MODE) return "Offset";
  if (s.mapEditor.enabledDrawingMode === COPY_ANNOTATION_STYLE_MODE) {
    return "Copier le style";
  }
  const meshHelperTool = selectActiveMeshHelperTool(s);
  if (meshHelperTool === "CREATE") return "Ajouter une maille";
  if (meshHelperTool === "NUMBER") return "Numéroter";
  if (selectIsCutAngleDrawActive(s)) return "Dessiner des coupes par angle";
  if (selectIsCutPlaneDrawActive(s)) return "Dessiner un plan de coupe";
  if (selectIsCutLineDrawActive(s)) {
    return s.annotations.newAnnotation?.cutSegment
      ? "Dessiner un segment de coupe"
      : "Dessiner une ligne de coupe";
  }
  if (s.mapEditor.enabledDrawingMode) {
    const draft = s.annotations.newAnnotation;
    // « Dessiner un réseau de points d'ancrage » (Features/anchorNetworks).
    if (draft?.isAnchorNetwork) return "Réseau de points d'ancrage";
    if (isBaseMapLinkLocateDraft(draft)) return "Repérage du trait de coupe";
    if (isBaseMapLinkDraft(draft)) return "Trait de coupe";
  }
  return selectTransformToolTitle(s);
}
