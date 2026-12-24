import { useDispatch, useSelector } from "react-redux";

import {
  Alert,
  Box,
  Paper,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import {
  setAutoMergeOnCommit,
  setAutoOffsetsOnCommit,
  setAvoidVisibleAnnotationsOnCommit,
  setCoplanarPoints3d,
  setJoinMergeIfPossible,
  setMeshBrushCreateAnnotation,
  setMeshBrushEdgeAnnotationType,
  setMeshBrushPartMode,
  setRepairMode,
  setTemplateBrushDuplicateTarget,
  setTemplateBrushPartMode,
  setTemplateBrushTargetMode,
} from "Features/mapEditor/mapEditorSlice";
import { REPAIR_MODES } from "Features/localizedRepair/constants/repairShortcuts";
import SwitchIgnoreSoftEdges from "Features/meshPaint/components/SwitchIgnoreSoftEdges";
import ToggleEdgeScope from "Features/meshPaint/components/ToggleEdgeScope";
import ToggleFaceScope from "Features/meshPaint/components/ToggleFaceScope";
import SectionOffsetHelper from "Features/offset/components/SectionOffsetHelper";
import { OFFSET_MODE } from "Features/offset/constants/offsetConstants";
import {
  selectIsMeshBrushStripMode,
  selectMeshBrushPartType,
} from "Features/meshPaint/utils/meshBrushSelectors";
import { isMeshBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import { selectHiddenAnnotationTemplateIdSet } from "Features/scopeVisibility/selectors/scopeVisibilitySelectors";
import { MESH_PAINT_PART_TYPES } from "Features/meshPaint/constants/meshPaintConstants";
import {
  BRUSH_PART_MODE_ADD,
  BRUSH_PART_MODE_REPLACE,
  BRUSH_TARGET_ANNOTATION,
  BRUSH_TARGET_PART,
} from "Features/hostParts/constants/hostPartConstants";
import { isSurfaceCutDraft } from "Features/surfaceCut/utils/surfaceCutTools";
import {
  selectIsCutAngleDrawActive,
  selectIsCutLineDrawActive,
  selectIsCutPlaneDrawActive,
  selectIsFaceCutDrawActive,
  selectIsThreedAxisLockAvailable,
  isCircleRadiusDraftFor3d,
  selectIsThreedPolylineClickDraw,
  selectIsThreedStripDraw,
} from "Features/threedDrawing/utils/templateFaceDrawSelectors";
import { getFaceCutLockedPart } from "Features/threedFaceCut/utils/resolveFaceCutLockedFace";
import { selectIsLoupeEnabled } from "Features/scopeConfig/utils/scopeConfigSelectors";

import CardLoupe from "Features/smartDetect/components/CardLoupe";
import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";
import SectionDrawingShape3D from "Features/revolutionAxes/components/SectionDrawingShape3D";
import SmartDetectContainer from "Features/smartDetect/components/SmartDetectContainer";
import CardSmartDetect from "Features/smartDetect/components/CardSmartDetect";
import SectionSurfaceDropOptions from "Features/smartDetect/components/SectionSurfaceDropOptions";
import SectionRoomOptions from "Features/smartDetect/components/SectionRoomOptions";
import SectionColorDetectOptions from "Features/smartDetect/components/SectionColorDetectOptions";
import CardColorDetectLoupe from "Features/smartDetect/components/CardColorDetectLoupe";
import SectionHighlightVectorizeOptions from "Features/smartDetect/components/SectionHighlightVectorizeOptions";
import SectionHeightCutDrawingOptions from "Features/heightCuts/components/SectionHeightCutDrawingOptions";
import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import SectionDrawingConstraints from "./SectionDrawingConstraints";
import SectionBaseMapLinkDrawingHelper, {
  SwitchBaseMapLinkAdaptScale,
} from "Features/baseMapLinks/components/SectionBaseMapLinkDrawingHelper";
import {
  isBaseMapLinkDraft,
  isBaseMapLinkLocateDraft,
} from "Features/baseMapLinks/utils/startBaseMapLinkTools";
import SectionDrawingPatternRepeat from "./SectionDrawingPatternRepeat";
import SectionFreehandOptions from "./SectionFreehandOptions";
import SectionDrawingSteps from "./SectionDrawingSteps";
import SectionDrawingTemplatePick from "./SectionDrawingTemplatePick";
import { BOUNDARY_DETECT_MODE } from "Features/mapEditor/constants/boundaryDetectMode";
import { COLOR_DETECT_MODE } from "Features/mapEditor/constants/colorDetectMode";
import { HIGHLIGHT_VECTORIZE_MODE } from "Features/mapEditor/constants/highlightVectorizeMode";
import { isFreehandDrawingMode } from "Features/mapEditor/constants/freehandDrawingMode";
import getEffectiveDetectionMode, {
  SMART_DETECT_UI_MODES,
} from "Features/mapEditor/utils/getEffectiveDetectionMode";
import SectionScene3dPickingStatus from "Features/scene3d/components/SectionScene3dPickingStatus";
import SectionMeshBrushPaintedTotal from "Features/meshPaint/components/SectionMeshBrushPaintedTotal";
import SectionSurfaceLayoutOptions from "Features/surfaceLayout/components/SectionSurfaceLayoutOptions";
import { selectIsSurfaceLayoutActive } from "Features/surfaceLayout/utils/surfaceLayoutSelectors";
import { selectIsObject3DPlacementActive } from "Features/threedEditor/utils/object3DPlacementSelectors";
import { selectIsTemplateCoteDrawActive } from "Features/threedDrawing/utils/templateCoteDrawSelectors";
import { selectIsTemplateRulerDrawActive } from "Features/threedDrawing/utils/templateRulerDrawSelectors";
import selectActiveThreedTool from "Features/threedDrawing/utils/selectActiveThreedTool";
import SectionThreedToolHelperContent from "Features/threedDrawing/components/SectionThreedToolHelperContent";
import SectionMeshCreateHelperContent from "Features/threedMesh/components/SectionMeshCreateHelperContent";
import SectionMeshNumberHelperContent from "Features/threedMesh/components/SectionMeshNumberHelperContent";
import SectionCutLineDrawHelperContent from "Features/threedCutLines/components/SectionCutLineDrawHelperContent";
import SectionCutPlaneDrawHelperContent from "Features/threedCutLines/components/SectionCutPlaneDrawHelperContent";
import SectionSectionBaseMapPlacementHelper from "Features/baseMapLinks/components/SectionSectionBaseMapPlacementHelper";
import { selectIsSectionBaseMapPlacementActive } from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import SectionRectangleNormalAxis from "Features/threedDrawing/components/SectionRectangleNormalAxis";
import { getDrawingToolByKey } from "Features/mapEditor/constants/drawingTools";
import SectionBlankBaseMapPlacementHelper from "Features/threedBaseMapCreate/components/SectionBlankBaseMapPlacementHelper";
import { selectIsBlankBaseMapPlacementActive } from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import SectionRevolveHelper from "Features/threedRevolve/components/SectionRevolveHelper";
import { selectIsRevolveActive } from "Features/threedRevolve/revolveSlice";
import SectionRectOpeningHelper from "Features/threedRectOpening/components/SectionRectOpeningHelper";
import { selectIsRectOpeningActive } from "Features/threedRectOpening/rectOpeningSlice";
import SectionOffsetZoneMoveHelper from "Features/offsetZones/components/SectionOffsetZoneMoveHelper";
import { selectOffsetZoneMoveActive } from "Features/offsetZones/offsetZoneMoveSlice";
import SectionReferencePointPlacementHelper from "Features/referencePoints/components/SectionReferencePointPlacementHelper";
import { selectIsReferencePointPlacementThreedActive } from "Features/referencePoints/utils/referencePointPlacement";
import SectionBlockLocalFramePlacementHelper from "Features/blocks/components/SectionBlockLocalFramePlacementHelper";
import { selectIsBlockLocalFramePlacementActive } from "Features/blocks/utils/blockLocalFramePlacement";
import SectionCutAngleDrawHelperContent from "Features/threedCutLines/components/SectionCutAngleDrawHelperContent";
import selectActiveMeshHelperTool from "Features/threedMesh/utils/selectActiveMeshHelperTool";
import SectionThreedAxisLockHelper from "Features/threedDrawing/components/SectionThreedAxisLockHelper";
import SectionTransformToolHelper2d from "Features/annotationTransform/components/SectionTransformToolHelper2d";
import { isTransformToolMode } from "Features/annotationTransform/utils/transformToolModes";
import SectionChangeStyleHelper from "Features/commandsToolbar/commands/changeStyle/SectionChangeStyleHelper";
import SectionHideAnnotationHelper from "Features/commandsToolbar/commands/hideAnnotation/SectionHideAnnotationHelper";
import SectionProcedureSourceDrawingHelper from "Features/annotationsAuto/components/SectionProcedureSourceDrawingHelper";
import SectionComponentDrawingHelper from "Features/annotationComponents/components/SectionComponentDrawingHelper";
import { CHANGE_STYLE_MODE } from "Features/commandsToolbar/commands/changeStyle/changeStyleMode";
import { HIDE_ANNOTATION_MODE } from "Features/commandsToolbar/commands/hideAnnotation/hideAnnotationMode";
import SectionNomenclatureItemHelper from "Features/annotationNomenclatures/components/SectionNomenclatureItemHelper";
import { NOMENCLATURE_ITEM_MODE } from "Features/annotationNomenclatures/constants/nomenclatureConstants";
import { COPY_ANNOTATION_STYLE_MODE } from "Features/annotations/constants/copyAnnotationStyleMode";
import SectionCopyAnnotationStyleHelper from "Features/annotations/components/SectionCopyAnnotationStyleHelper";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import { getBaseMapVectorImport } from "Features/vectorImport/utils/vectorImportSource";
import SectionVectorBrushOptions from "Features/vectorImport/components/SectionVectorBrushOptions";
import SectionAutoLineOptions from "Features/vectorImport/components/SectionAutoLineOptions";
import SectionAutoLineHover from "Features/vectorImport/components/SectionAutoLineHover";
import { AUTO_LINE_MODE } from "Features/commandsToolbar/commands/autoLine/autoLineMode";
import { AUTO_OUTLINE_MODE } from "Features/commandsToolbar/commands/autoOutline/autoOutlineMode";

// Modes that select existing geometry — no smart detect needed
const SEGMENT_SELECT_MODES = [
  "TECHNICAL_RETURN",
  "CUT_SEGMENT",
  "ISOLATE_SEGMENT",
  "SPLIT_POLYLINE",
  "SPLIT_POLYLINE_CLICK",
];

// Shortcuts of the 3D OBJECT_3D placement mode (Dessin module toggled to 3D)
// — handled by object3DPlacementController.
const THREED_PLACEMENT_SHORTCUTS = [
  { key: "← →", label: "Tourner l'objet de 10°" },
  { key: "⇧ ← →", label: "Tourner l'objet de 1°" },
  { key: "R", label: "Réinitialiser la rotation" },
  { key: "Esc", label: "Quitter le mode dessin" },
];

// Shortcuts of the 3D line / face drawing (useDrawingPointerHandlers). Esc
// (« Terminer / Quitter ») is shown in the header of the helper.
const THREED_DRAWING_SHORTCUTS = [
  { key: "Entrée", label: "Terminer le dessin" },
];

// A line drawn click by click in 3D: T toggles its last point to an arc
// point (2D parity, SectionShortcutHelpers).

// Line / surface circle drawn from its centre and radius in 3D: the 2nd
// click commits (useDrawingPointerHandlers), Enter does nothing.
const THREED_CIRCLE_RADIUS_MESSAGE =
  "Cliquez le centre du cercle, puis un point du cercle (ou tapez le rayon)";
const THREED_CIRCLE_RADIUS_SHORTCUTS = [
  { key: "Esc", label: "Annuler le centre / Quitter le dessin" },
];

const THREED_POLYLINE_SHORTCUTS = [
  ...THREED_DRAWING_SHORTCUTS,
  { key: "T", label: "Basculer le dernier point en arc" },
];

// A band (STRIP) drawn in 3D: S flips its side (2D parity,
// SectionShortcutHelpers).
const THREED_STRIP_FLIP_SHORTCUT = {
  key: "S",
  label: "Inverser le sens de la bande",
};

// Shortcuts of « Couper une surface » (2D): the segment cuts at its 2nd click.
const SURFACE_CUT_SHORTCUTS = [
  { key: "Entrée", label: "Couper (polyligne)" },
  { key: "Tab", label: "Segment / Polyligne" },
  { key: "Esc", label: "Annuler le trait / Quitter" },
];

// Shortcuts of the "Coupe face" tools (useDrawingToolHotkeys for the tool
// letters, useDrawingPointerHandlers for the rest). The typed dimension /
// distance / length keys are shown by the « Contraintes » card, the arrow
// keys of the segment / polyline by the « Verrou d'axe » card.
const FACE_CUT_SHORTCUTS = [
  { key: "Tab", label: "Outil suivant" },
  { key: "K / L / R", label: "Segment / Polyligne / Rectangle" },
  { key: "H / V", label: "Découpe horizontale / verticale" },
  { key: "S", label: "Changer de côté (découpe verticale)" },
  { key: "0-9", label: "Longueur du segment (segment / polyligne)" },
  { key: "Entrée", label: "Couper" },
  { key: "Esc", label: "Annuler le tracé / Quitter" },
];

// Message of each "Coupe face" tool, by its key (enabledDrawingMode).
const FACE_CUT_MESSAGES = {
  FACE_CUT_SEGMENT:
    "Cliquez 2 points sur une face pour la couper (0-9 : longueur, ↑ → ↓ : verrou d'axe)",
  FACE_CUT_POLYLINE:
    "Cliquez les points du tracé sur une face (0-9 : longueur, ↑ → ↓ : verrou d'axe, Entrée pour couper)",
  FACE_CUT_RECTANGLE:
    "Cliquez les 2 angles du rectangle sur une face (X / Y pour saisir les dimensions)",
  FACE_CUT_HORIZONTAL:
    "Survolez une face : cliquez pour la couper à l'horizontale (un mur devient un maillage, une surface courbe est découpée en pièces)",
  FACE_CUT_VERTICAL:
    "Survolez une face : cliquez pour la couper à la verticale (une révolution se coupe le long d'un méridien)",
};
// Tool launched on a selected face: every tool cuts that face only.
const FACE_CUT_LOCKED_MESSAGE =
  "Face sélectionnée : la coupe se fera sur cette face";

// Shortcuts of the 3D two-click cote (useDrawingPointerHandlers): the 2nd
// click commits, the typed length is shown by the « Contraintes » card.
const THREED_COTE_SHORTCUTS = [
  { key: "0-9", label: "Longueur de la cote" },
  { key: "Esc", label: "Annuler le point / Quitter" },
];

// Shortcuts of the 3D ruler (dimension chain, useDrawingPointerHandlers):
// each segment can take a typed length, Enter / a double click end the chain.
const THREED_RULER_SHORTCUTS = [
  { key: "0-9", label: "Longueur du segment" },
  { key: "Entrée", label: "Terminer la règle" },
  { key: "Esc", label: "Terminer / Quitter la règle" },
];

// Shortcuts of the « Pinceau » (useMeshBrushPointerHandlers).
const THREED_MESH_BRUSH_SHORTCUTS = [
  { key: "Clic", label: "Peindre / retirer la peinture" },
  { key: "Esc", label: "Quitter le pinceau" },
];

// Shortcuts of « Calepinage surface » (useSurfaceLayoutPointerHandlers).
const THREED_SURFACE_LAYOUT_SHORTCUTS = [
  { key: "Clic", label: "Poser la plaque et calepiner la surface" },
  { key: "A", label: "Changer le coin d'accroche" },
  { key: "R", label: "Tourner la plaque de 90°" },
  { key: "Esc", label: "Quitter" },
];

// Section mark (Fonds de plan module): a two-click segment, nothing to
// finish.
const SECTION_MARK_SHORTCUTS = [{ key: "Esc", label: "Quitter" }];

// Shortcuts of the « Vectoriser au surligneur » tool (InteractionLayer
// HIGHLIGHT_VECTORIZE_MODE gesture; F and Z / W are shown in its options
// card).
const HIGHLIGHT_VECTORIZE_SHORTCUTS = [
  { key: "Clic", label: "Démarrer / arrêter le surlignage" },
  { key: "Shift", label: "Verrouiller la direction du geste" },
  { key: "Entrée", label: "Vectoriser les zones surlignées" },
  { key: "Esc", label: "Vectoriser / Quitter" },
];

// Shortcuts of the « Dessin libre » tools (InteractionLayer freehand
// gesture; F is shown in their options card).
const FREEHAND_SHORTCUTS = [
  { key: "Clic", label: "Démarrer / terminer le tracé" },
  { key: "Esc", label: "Annuler le tracé / Quitter" },
];

// Shortcuts of the « Détection de frontière auto » tool (same gesture; Z / W
// are shown in its options card).
const BOUNDARY_DETECT_SHORTCUTS = [
  { key: "Clic", label: "Démarrer / arrêter le surlignage" },
  { key: "Shift", label: "Verrouiller la direction du geste" },
  { key: "Entrée", label: "Détecter la frontière surlignée" },
  { key: "Esc", label: "Détecter / Quitter" },
];

// Shortcuts of the « Pinceau » armed in the 2D editor (template brush:
// InteractionLayer MESH_BRUSH branch + useTemplateBrushClick).
const TEMPLATE_BRUSH_2D_SHORTCUTS = [
  { key: "Clic", label: "Appliquer le gabarit / dupliquer" },
  { key: "D", label: "Dupliquer l'annotation cible" },
  { key: "Esc", label: "Quitter le pinceau" },
];

// ---------------------------------------------------------------------------
// SectionRepairModes — localized-repair type selector (Auto / L / T / Lissage),
// one selectable line per mode with its keyboard shortcut at the end.
// ---------------------------------------------------------------------------

function SectionRepairModes() {
  const dispatch = useDispatch();
  const repairMode = useSelector((s) => s.mapEditor.repairMode);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
        Type de réparation
      </Typography>
      {REPAIR_MODES.map(({ mode, label, shortcut }) => {
        const selected = repairMode === mode;
        return (
          <Paper
            key={mode}
            elevation={0}
            onClick={() => dispatch(setRepairMode(mode))}
            sx={{
              px: 1,
              py: 0.5,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              border: "1px solid",
              borderColor: selected ? "primary.main" : "transparent",
              bgcolor: selected ? "primary.main" : "background.default",
              color: selected ? "primary.contrastText" : "text.secondary",
              "&:hover": {
                bgcolor: selected ? "primary.main" : "action.hover",
              },
            }}
          >
            <Typography
              variant="caption"
              sx={{ fontWeight: selected ? 600 : 400 }}
            >
              {label}
            </Typography>
            <Box
              sx={{
                px: 0.5,
                py: 0,
                borderRadius: 0.5,
                bgcolor: selected ? "rgba(255,255,255,0.25)" : "action.hover",
                color: selected ? "primary.contrastText" : "text.secondary",
                fontSize: "0.65rem",
                fontWeight: 600,
                lineHeight: 1.4,
              }}
            >
              {shortcut}
            </Box>
          </Paper>
        );
      })}
    </Box>
  );
}

// ---------------------------------------------------------------------------
// SectionDrawingHelperContent — per-drawing-mode helper cards (loupe, smart
// detect, mode switches, shortcut helpers). Shared by the floating
// PopperDrawingHelper and the Dessin left panel.
// ---------------------------------------------------------------------------

// Loupe card, or (loupe disabled in the Dessin module configuration) a hidden
// container so SmartDetectLayer stays mounted — the RECTANGLE / SMART_DETECT
// OpenCV detection runs in it (canvas drawImage + toDataURL work unrendered).
function LoupeSlot({ enabled }) {
  if (enabled) return <CardLoupe />;
  return (
    <Box sx={{ display: "none" }}>
      <SmartDetectContainer />
    </Box>
  );
}

export default function SectionDrawingHelperContent() {
  const dispatch = useDispatch();

  // strings

  const meshBrushHiddenS =
    "Le gabarit actif est masqué : les parties peintes ne seront pas visibles.";
  const meshBrushOptionsS = "Options de peinture";
  const meshBrushPartS = "Partie peinte";
  const meshBrushFaceS = "Facette";
  const meshBrushEdgeS = "Arête";
  const meshBrushCreateAnnotationS = "Créer une annotation";
  const meshBrushEdgeAnnotationS = "Annotation créée";
  const meshBrushLineS = "Ligne";
  const meshBrushStripS = "Bande";
  const meshBrushFaceScopeS = "Faces peintes";
  const meshBrushEdgeScopeS = "Arêtes peintes";
  const templateBrushConvertS =
    "Cliquez sur une annotation pour lui appliquer le gabarit";
  const templateBrushDuplicateS =
    "Cliquez sur une annotation pour la dupliquer avec le gabarit";
  const templateBrushSwitchS = "Dupliquer l'annotation cible";
  const templateBrushTargetS = "Cible du pinceau";
  const templateBrushTargetAnnotationS = "Annotation";
  const templateBrushTargetPartS = "Partie";
  const templateBrushPartModeS = "Partie déjà peinte";
  const templateBrushPartModeAddS = "Ajouter";
  const templateBrushPartModeReplaceS = "Remplacer";
  const templateBrushPartZoneS =
    "Cliquez sur une zone d'une surface pour la peindre avec le gabarit";
  const templateBrushPartSegmentS =
    "Cliquez sur un segment d'une surface, d'une ligne ou d'une bande pour le peindre avec le gabarit";
  const templateBrushHiddenS =
    "Le gabarit actif est masqué : les annotations converties ou dupliquées ne seront pas visibles.";
  const boundaryDetectS =
    "Clic : surlignez la frontière à cheval sur le vide et le plan, clic pour arrêter. Entrée : la ligne suit la limite entre les deux.";
  const boundaryDetectBrushHintS =
    "Largeur du trait à l'écran, quel que soit le zoom : la frontière est cherchée sous le trait uniquement.";
  const highlightVectorizeS =
    "Clic : surlignez les points à suivre, clic pour arrêter (autant de zones que nécessaire). Entrée : la ligne passe par les points surlignés.";
  const surfaceCutS =
    "Tracez un trait à travers la surface : elle est coupée en autant d'annotations que de morceaux";
  const coplanarPointsS = "Points coplanaires";

  // data

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  // threedEditor tool armed from « Outils de dessin » (Extruder / Déplacer /
  // Tourner in the 3D editor): its own helper body, no drawing state.
  const activeThreedTool = useSelector(selectActiveThreedTool);
  // « Ajouter une maille » (Maillage module, CREATE tool of the meshing mode).
  const meshHelperTool = useSelector(selectActiveMeshHelperTool);
  // « + fond de plan » of a section mark (3D editor): its own helper body.
  const sectionBaseMapPlacementActive = useSelector(
    selectIsSectionBaseMapPlacementActive
  );
  const blankBaseMapPlacementActive = useSelector(
    selectIsBlankBaseMapPlacementActive
  );
  // « Révolution » command (Features/threedRevolve).
  const revolveActive = useSelector(selectIsRevolveActive);
  // « Ouverture rectangulaire » command (Features/threedRectOpening).
  const rectOpeningActive = useSelector(selectIsRectOpeningActive);
  // « Déplacer » on an offset zone (3D editor): its own helper body.
  const offsetZoneMoveActive = useSelector(selectOffsetZoneMoveActive);
  const referencePointPlacementThreedActive = useSelector(
    selectIsReferencePointPlacementThreedActive
  );
  const blockLocalFramePlacementActive = useSelector(
    selectIsBlockLocalFramePlacementActive
  );
  const smartDetectEnabled = useSelector((s) => s.mapEditor.smartDetectEnabled);
  // Configuration > Dessin > Loupe: false hides the loupe card (2D only).
  const loupeEnabled = useSelector(selectIsLoupeEnabled);
  // Dessin module toggled to its 3D editor: the drawing state drives a 3D
  // mode. The 2D-only helpers (loupe, 2D shortcuts, image detection) must
  // not mount — CardLoupe's SmartZoomContext only exists in the 2D editor.
  const isThreedToggledEditor = useSelector((s) =>
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
  // Which 3D mode the drawing state drives: OBJECT_3D placement, the
  // two-click cote, or (default) the line / face drawing.
  const isObject3DPlacement = useSelector(selectIsObject3DPlacementActive);
  const isThreedCoteDraw = useSelector(selectIsTemplateCoteDrawActive);
  const isThreedRulerDraw = useSelector(selectIsTemplateRulerDrawActive);
  // « Pinceau »: "FACE" (Surface template) / "EDGE" (Ligne template), null
  // when the brush is not armed.
  const meshBrushPartType = useSelector(selectMeshBrushPartType);
  const isMeshBrush = Boolean(meshBrushPartType);
  // « Créer une annotation »: a painted part the plan can
  // hold becomes a 2D annotation instead of a paint row.
  const meshBrushCreateAnnotation = useSelector(
    (s) => s.mapEditor.meshBrushCreateAnnotation
  );
  // Scope of one click: a three-state toggle per part type (ToggleFaceScope /
  // ToggleEdgeScope), the one of the current type is shown.
  const isMeshBrushFace = meshBrushPartType === MESH_PAINT_PART_TYPES.FACE;
  // Edge brush with « Créer une annotation »: a bare edge becomes a line or
  // a band (S flips the band's side, previewed on hover).
  const meshBrushEdgeAnnotationType = useSelector(
    (s) => s.mapEditor.meshBrushEdgeAnnotationType
  );
  const isMeshBrushStripMode = useSelector(selectIsMeshBrushStripMode);
  // « Calepinage surface » (RECTANGLE template, 3D): one click lays the
  // plates over the hovered surface of revolution.
  const isSurfaceLayout = useSelector(selectIsSurfaceLayoutActive);
  // « Pinceau » armed in the 2D editor (template brush): the click converts
  // the annotation to the armed template, or duplicates it with that
  // template when the switch below is on (hotkey D, InteractionLayer).
  const isTemplateBrush2d =
    !isThreedToggledEditor && isMeshBrushDrawingMode(enabledDrawingMode);
  const templateBrushDuplicateTarget = useSelector(
    (s) => s.mapEditor.templateBrushDuplicateTarget
  );
  // Base map imported from a vector file: the brush also detects its vectors.
  const mainBaseMap = useMainBaseMap();
  const hasImportedVectors = Boolean(getBaseMapVectorImport(mainBaseMap));
  // « Partie » target: the click paints a zone (surface template) or a
  // segment (line template) of a polygon with a linked annotation
  // (Features/hostParts).
  const isTemplateBrushPart =
    useSelector((s) => s.mapEditor.templateBrushTargetMode) ===
    BRUSH_TARGET_PART;
  // on a part already painted with another template: stack or replace
  const templateBrushPartMode = useSelector(
    (s) => s.mapEditor.templateBrushPartMode
  );
  const templateBrushDraftType = useSelector(
    (s) => s.annotations.newAnnotation?.type
  );
  // Ligne template on the « Partie » target: the options of the 3D brush
  // (edge scope, « Créer une annotation ») apply to the clicked segments.
  const isTemplateBrushLinePart =
    isTemplateBrush2d &&
    isTemplateBrushPart &&
    Boolean(templateBrushDraftType) &&
    templateBrushDraftType !== "POLYGON";
  // The armed template (or its listing) is hidden: a paint would not show
  // (3D), a converted / duplicated annotation would vanish (2D) — warn.
  const isArmedTemplateHidden = useSelector((s) => {
    const na = s.annotations.newAnnotation;
    if (!na?.annotationTemplateId) return false;
    return (
      selectHiddenAnnotationTemplateIdSet(s).has(na.annotationTemplateId) ||
      Boolean(
        na.listingId && s.listings.hiddenListingsIds?.includes(na.listingId)
      )
    );
  });
  const isMeshBrushTemplateHidden = isMeshBrush && isArmedTemplateHidden;
  // Lines and cotes can land their points on a scan base map: show the
  // status of its picking data (being prepared / ready). Not the brush: it
  // paints annotation parts only.
  const canDrawOnScan = useSelector(
    (s) =>
      s.annotations.newAnnotation?.type === "POLYLINE" ||
      selectIsTemplateCoteDrawActive(s) ||
      selectIsTemplateRulerDrawActive(s)
  );
  // A line drawn click by click in the 3D editor (template or "Dessin"):
  // the arc toggle (T) and the « Points coplanaires » switch — once 3 points
  // are placed, the next ones stay on their plane (DrawingOverlayThreed).
  const isThreedPolylineClickDraw = useSelector(
    selectIsThreedPolylineClickDraw
  );
  // A band (band tools of a line) drawn in the 3D editor: S flips its side.
  const isThreedStripDraw = useSelector(selectIsThreedStripDraw);
  // A line / surface circle on its centre / radius tool in the 3D editor.
  const isThreedCircleRadiusDraw = useSelector((s) =>
    isCircleRadiusDraftFor3d(
      s.annotations.newAnnotation,
      s.mapEditor.enabledDrawingMode
    )
  );
  const coplanarPoints3d = useSelector((s) => s.mapEditor.coplanarPoints3d);
  // Arrow-key axis lock (↑ → ↓ / ←) of the point-by-point 3D flows: its
  // own card, with the axis each arrow locks from the camera orientation.
  const isThreedAxisLockAvailable = useSelector(
    selectIsThreedAxisLockAvailable
  );
  // Cut line (Maillage module): its own helper body.
  const isCutLineDraw = useSelector(selectIsCutLineDrawActive);
  const isCutPlaneDraw = useSelector(selectIsCutPlaneDrawActive);
  const isCutAngleDraw = useSelector(selectIsCutAngleDrawActive);
  // "Coupe face" (3D): one message per tool, its own shortcuts.
  const isFaceCut = useSelector(selectIsFaceCutDrawActive);
  const showRectangleNormalAxis =
    isThreedToggledEditor &&
    !isFaceCut &&
    getDrawingToolByKey(enabledDrawingMode)?.behavior === "RECTANGLE";
  // Launched on a selected face: the cut is bound to it.
  const hasFaceCutLock = useSelector(
    (s) => selectIsFaceCutDrawActive(s) && Boolean(getFaceCutLockedPart(s))
  );
  const faceCutMessage = isFaceCut
    ? hasFaceCutLock
      ? FACE_CUT_LOCKED_MESSAGE
      : (FACE_CUT_MESSAGES[enabledDrawingMode] ??
        "Tracez sur une face pour la couper")
    : null;
  const threedMessage = isObject3DPlacement
    ? "Cliquez sur le plan pour poser l'objet 3D"
    : isThreedCoteDraw
      ? "Cliquez le 1ᵉʳ point de la cote, puis le 2ᵉ (plan, face, sommet, arête ou axe)"
      : isThreedRulerDraw
        ? "Cliquez les points de la règle (plan, face, sommet, arête ou axe) — Entrée ou double-clic pour terminer"
        : isSurfaceLayout
          ? "Survolez une surface plane ou de révolution, puis cliquez pour poser la plaque et calepiner toute la surface"
          : isMeshBrush
            ? meshBrushPartType === MESH_PAINT_PART_TYPES.EDGE
              ? "Cliquez une arête pour la peindre (re-cliquez pour retirer)"
              : "Cliquez une face pour la peindre (re-cliquez pour retirer)"
            : (faceCutMessage ??
              (isThreedCircleRadiusDraw
                ? THREED_CIRCLE_RADIUS_MESSAGE
                : "Cliquez pour poser les points du tracé"));
  const threedBaseShortcuts = isObject3DPlacement
    ? THREED_PLACEMENT_SHORTCUTS
    : isThreedCoteDraw
      ? THREED_COTE_SHORTCUTS
      : isThreedRulerDraw
        ? THREED_RULER_SHORTCUTS
        : isSurfaceLayout
          ? THREED_SURFACE_LAYOUT_SHORTCUTS
          : isMeshBrush
            ? THREED_MESH_BRUSH_SHORTCUTS
            : isFaceCut
              ? FACE_CUT_SHORTCUTS
              : isThreedPolylineClickDraw
                ? THREED_POLYLINE_SHORTCUTS
                : isThreedCircleRadiusDraw
                  ? THREED_CIRCLE_RADIUS_SHORTCUTS
                  : THREED_DRAWING_SHORTCUTS;
  const threedShortcuts =
    isThreedStripDraw || isMeshBrushStripMode
      ? [...threedBaseShortcuts, THREED_STRIP_FLIP_SHORTCUT]
      : threedBaseShortcuts;
  const autoMergeOnCommit = useSelector((s) => s.mapEditor.autoMergeOnCommit);
  const autoOffsetsOnCommit = useSelector(
    (s) => s.mapEditor.autoOffsetsOnCommit
  );
  const avoidVisibleAnnotationsOnCommit = useSelector(
    (s) => s.mapEditor.avoidVisibleAnnotationsOnCommit
  );
  const joinMergeIfPossible = useSelector(
    (s) => s.mapEditor.joinMergeIfPossible
  );
  const isSegmentSelectMode = SEGMENT_SELECT_MODES.includes(enabledDrawingMode);
  // « Couper une surface »: a POLYLINE_* mode drawing a trace, not an
  // annotation — no image detection, no offset.
  const isSurfaceCut = useSelector((s) =>
    isSurfaceCutDraft(s.annotations.newAnnotation)
  );
  // Section mark (Fonds de plan module): its own instruction, no image
  // detection nor offset; locating one on a vertical base map adds the
  // « Adapter l'échelle » option and drops the length constraints (the
  // length is the mark's).
  const isSectionMarkDraw = useSelector(
    (s) =>
      Boolean(s.mapEditor.enabledDrawingMode) &&
      isBaseMapLinkDraft(s.annotations.newAnnotation)
  );
  const isSectionMarkLocate = useSelector(
    (s) =>
      Boolean(s.mapEditor.enabledDrawingMode) &&
      isBaseMapLinkLocateDraft(s.annotations.newAnnotation)
  );
  const showSmartDetectCard =
    !isSurfaceCut &&
    !isSectionMarkDraw &&
    SMART_DETECT_UI_MODES.includes(enabledDrawingMode);
  const showAutoMerge =
    enabledDrawingMode === "POLYGON_RECTANGLE" ||
    enabledDrawingMode === "POLYGON_CLICK";
  const showAutoOffsets = enabledDrawingMode === "POLYGON_CLICK";
  const showAvoidVisibleAnnotations =
    enabledDrawingMode === "POLYGON_RECTANGLE" ||
    enabledDrawingMode === "POLYGON_CLICK" ||
    enabledDrawingMode === "SURFACE_DROP";
  // Annotation-drawing modes of the 2D drawing helper: not the 3D-toggled
  // placement branch nor the non-annotation segment-select/repair modes.
  const isAnnotationDrawing2d =
    !isThreedToggledEditor &&
    !isSegmentSelectMode &&
    !isSurfaceCut &&
    !isSectionMarkDraw &&
    Boolean(enabledDrawingMode) &&
    ![
      "REASSIGN_TEMPLATE",
      "MESH_BRUSH",
      "LOCALIZED_REPAIR",
      "JOIN_ANNOTATIONS",
      "CHAT_REPAIR",
    ].includes(enabledDrawingMode);

  // Kept for future use (e.g. to conditionally show helper UI per target).
  // Referenced here so the helper stays imported by the component.
  const effectiveDetection = getEffectiveDetectionMode({
    enabledDrawingMode,
    smartDetectEnabled,
  });
  void effectiveDetection;

  // render

  if (sectionBaseMapPlacementActive) {
    return <SectionSectionBaseMapPlacementHelper />;
  }
  if (blankBaseMapPlacementActive) {
    return <SectionBlankBaseMapPlacementHelper />;
  }
  if (revolveActive) {
    return <SectionRevolveHelper />;
  }
  if (rectOpeningActive) {
    return <SectionRectOpeningHelper />;
  }
  if (offsetZoneMoveActive) {
    return <SectionOffsetZoneMoveHelper />;
  }
  // « Ajouter un point de repère » armed in the 3D editor: its own body
  // (hint, typed X / Y / Z, shortcuts).
  if (referencePointPlacementThreedActive) {
    return <SectionReferencePointPlacementHelper />;
  }
  // « Déplacer le repère local » of a block, armed in the 3D editor.
  if (blockLocalFramePlacementActive) {
    return <SectionBlockLocalFramePlacementHelper />;
  }

  if (meshHelperTool === "CREATE") {
    return <SectionMeshCreateHelperContent />;
  }
  if (meshHelperTool === "NUMBER") {
    return <SectionMeshNumberHelperContent />;
  }

  // « Dessiner une ligne de coupe » (Maillage module): the trace mode
  // (Libre / X / Y / Z), the « Décalage » and its shortcuts — not the
  // generic polyline helper.
  if (isCutAngleDraw) {
    return <SectionCutAngleDrawHelperContent />;
  }
  if (isCutPlaneDraw) {
    return <SectionCutPlaneDrawHelperContent />;
  }
  if (isCutLineDraw) {
    return <SectionCutLineDrawHelperContent />;
  }

  if (activeThreedTool) {
    return <SectionThreedToolHelperContent tool={activeThreedTool} />;
  }

  // 2D « Déplacer » / « Tourner »: the loupe (to aim at the points) + the
  // tool's own helper body.
  if (!isThreedToggledEditor && isTransformToolMode(enabledDrawingMode)) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column" }}>
        {loupeEnabled ? (
          <Box sx={{ p: 1, pb: 0 }}>
            <CardLoupe />
          </Box>
        ) : (
          <LoupeSlot enabled={false} />
        )}
        <SectionTransformToolHelper2d mode={enabledDrawingMode} />
      </Box>
    );
  }

  // « Changer de style » armed from the commands toolbar (2D and 3D): the
  // selection + the template picker, no loupe / smart detect.
  if (enabledDrawingMode === CHANGE_STYLE_MODE) {
    return <SectionChangeStyleHelper />;
  }

  // « Offset » armed from the commands toolbar (2D and 3D): the step, the
  // edge scope and the typed distance.
  if (enabledDrawingMode === OFFSET_MODE) {
    return <SectionOffsetHelper />;
  }

  // « Masquer l'annotation » armed from the commands toolbar (2D and 3D):
  // the hint + the count of hidden items, no loupe / smart detect.
  if (enabledDrawingMode === HIDE_ANNOTATION_MODE) {
    return <SectionHideAnnotationHelper />;
  }

  // « Ajouter un item » of a nomenclature armed from the commands toolbar
  // (2D): the two clicks.
  if (enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
    return <SectionNomenclatureItemHelper />;
  }

  // « Ligne auto » armed from the commands toolbar (2D): the options of the
  // detection of the walls drawn by the vectors of the base map.
  if (enabledDrawingMode === AUTO_LINE_MODE) {
    return <SectionAutoLineOptions />;
  }

  // « Contour auto »: same options, bands only.
  if (enabledDrawingMode === AUTO_OUTLINE_MODE) {
    return <SectionAutoLineOptions outline />;
  }

  // « Copier le style » brush armed from ToolbarEditAnnotation (2D and 3D).
  if (enabledDrawingMode === COPY_ANNOTATION_STYLE_MODE) {
    return <SectionCopyAnnotationStyleHelper />;
  }

  return (
    <Box sx={{ p: 1, display: "flex", flexDirection: "column", gap: 1 }}>
      {/* « Forme 3D »: revolution around the axis placed on the base map
          (2D, revolving drafts only — null otherwise). */}
      {isAnnotationDrawing2d && <SectionDrawingShape3D />}
      {!isThreedToggledEditor &&
        !isSegmentSelectMode &&
        enabledDrawingMode !== "REASSIGN_TEMPLATE" &&
        !isTemplateBrush2d &&
        enabledDrawingMode !== "LOCALIZED_REPAIR" &&
        enabledDrawingMode !== "JOIN_ANNOTATIONS" &&
        enabledDrawingMode !== "CHAT_REPAIR" &&
        enabledDrawingMode !== BOUNDARY_DETECT_MODE &&
        enabledDrawingMode !== HIGHLIGHT_VECTORIZE_MODE &&
        !isFreehandDrawingMode(enabledDrawingMode) &&
        enabledDrawingMode !== COLOR_DETECT_MODE && (
          <LoupeSlot enabled={loupeEnabled} />
        )}
      {/* « Auto » tool: its own loupe — a few pixels under the cursor,
          magnified, and the colour a click would pick */}
      {!isThreedToggledEditor && enabledDrawingMode === COLOR_DETECT_MODE && (
        <CardColorDetectLoupe />
      )}
      {/* Source annotation of a procedure being drawn (2D): the procedure's
          own schematic — null otherwise. */}
      {!isThreedToggledEditor && <SectionProcedureSourceDrawingHelper />}
      {/* « Composant » template: the templates it generates, to check */}
      <SectionComponentDrawingHelper />
      {isThreedToggledEditor && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {threedMessage}
        </Box>
      )}
      {isThreedToggledEditor && isMeshBrush && isMeshBrushTemplateHidden && (
        <Alert severity="warning" sx={{ py: 0, fontSize: "0.8125rem" }}>
          {meshBrushHiddenS}
        </Alert>
      )}
      {isThreedToggledEditor && isMeshBrush && (
        <WhiteSectionGeneric>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
            <Typography variant="body2" sx={{ fontWeight: "bold" }}>
              {meshBrushOptionsS}
            </Typography>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                {meshBrushPartS}
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={meshBrushPartType}
                onChange={(e, value) => {
                  if (value) dispatch(setMeshBrushPartMode(value));
                }}
              >
                <ToggleButton
                  value={MESH_PAINT_PART_TYPES.FACE}
                  sx={{ py: 0.25, px: 1, textTransform: "none" }}
                >
                  {meshBrushFaceS}
                </ToggleButton>
                <ToggleButton
                  value={MESH_PAINT_PART_TYPES.EDGE}
                  sx={{ py: 0.25, px: 1, textTransform: "none" }}
                >
                  {meshBrushEdgeS}
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                {isMeshBrushFace ? meshBrushFaceScopeS : meshBrushEdgeScopeS}
              </Typography>
              {isMeshBrushFace ? <ToggleFaceScope /> : <ToggleEdgeScope />}
            </Box>
            {!isMeshBrushFace && <SwitchIgnoreSoftEdges />}
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                {meshBrushCreateAnnotationS}
              </Typography>
              <Switch
                size="small"
                checked={Boolean(meshBrushCreateAnnotation)}
                onChange={(e) =>
                  dispatch(setMeshBrushCreateAnnotation(e.target.checked))
                }
              />
            </Box>
            {!isMeshBrushFace && (
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {meshBrushEdgeAnnotationS}
                </Typography>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={
                    meshBrushCreateAnnotation
                      ? meshBrushEdgeAnnotationType
                      : null
                  }
                  onChange={(e, value) => {
                    if (!value) return;
                    // A paint row carries no annotation type: choosing one
                    // turns « Créer une annotation » on.
                    dispatch(setMeshBrushEdgeAnnotationType(value));
                    if (!meshBrushCreateAnnotation)
                      dispatch(setMeshBrushCreateAnnotation(true));
                  }}
                >
                  <ToggleButton
                    value="POLYLINE"
                    sx={{ py: 0.25, px: 1, textTransform: "none" }}
                  >
                    {meshBrushLineS}
                  </ToggleButton>
                  <ToggleButton
                    value="STRIP"
                    sx={{ py: 0.25, px: 1, textTransform: "none" }}
                  >
                    {meshBrushStripS}
                  </ToggleButton>
                </ToggleButtonGroup>
              </Box>
            )}
            <SectionMeshBrushPaintedTotal />
          </Box>
        </WhiteSectionGeneric>
      )}
      {isThreedToggledEditor && isSurfaceLayout && (
        <SectionSurfaceLayoutOptions />
      )}
      {isThreedToggledEditor && canDrawOnScan && !isMeshBrush && (
        <SectionScene3dPickingStatus />
      )}
      {isThreedToggledEditor && isThreedPolylineClickDraw && (
        <Paper
          variant="outlined"
          sx={{
            p: 1,
            borderRadius: 1,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2">{coplanarPointsS}</Typography>
          <Switch
            size="small"
            checked={Boolean(coplanarPoints3d)}
            onChange={(e) => dispatch(setCoplanarPoints3d(e.target.checked))}
          />
        </Paper>
      )}
      {isThreedToggledEditor && isThreedAxisLockAvailable && (
        <SectionThreedAxisLockHelper />
      )}
      {enabledDrawingMode === "LOCALIZED_REPAIR" && <SectionRepairModes />}
      {enabledDrawingMode === "REASSIGN_TEMPLATE" && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          Cliquez sur une annotation pour modifier son gabarit
        </Box>
      )}
      {isTemplateBrush2d && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {isTemplateBrushPart
            ? templateBrushDraftType === "POLYGON"
              ? templateBrushPartZoneS
              : templateBrushPartSegmentS
            : templateBrushDuplicateTarget
              ? templateBrushDuplicateS
              : templateBrushConvertS}
        </Box>
      )}
      {isTemplateBrush2d && (hasImportedVectors || isTemplateBrushLinePart) && (
        <SectionVectorBrushOptions
          hasImportedVectors={hasImportedVectors}
          isLinePartTarget={isTemplateBrushLinePart}
        />
      )}
      {isTemplateBrush2d && isArmedTemplateHidden && (
        <Alert severity="warning" sx={{ py: 0, fontSize: "0.8125rem" }}>
          {templateBrushHiddenS}
        </Alert>
      )}
      {isTemplateBrush2d && (
        <Paper
          variant="outlined"
          sx={{
            p: 1,
            borderRadius: 1,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2">{templateBrushTargetS}</Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={
              isTemplateBrushPart ? BRUSH_TARGET_PART : BRUSH_TARGET_ANNOTATION
            }
            onChange={(e, value) => {
              if (value) dispatch(setTemplateBrushTargetMode(value));
            }}
          >
            <ToggleButton
              value={BRUSH_TARGET_PART}
              sx={{ py: 0.25, px: 1, textTransform: "none" }}
            >
              {templateBrushTargetPartS}
            </ToggleButton>
            <ToggleButton
              value={BRUSH_TARGET_ANNOTATION}
              sx={{ py: 0.25, px: 1, textTransform: "none" }}
            >
              {templateBrushTargetAnnotationS}
            </ToggleButton>
          </ToggleButtonGroup>
        </Paper>
      )}
      {isTemplateBrush2d && isTemplateBrushPart && (
        <Paper
          variant="outlined"
          sx={{
            p: 1,
            borderRadius: 1,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2">{templateBrushPartModeS}</Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={
              templateBrushPartMode === BRUSH_PART_MODE_REPLACE
                ? BRUSH_PART_MODE_REPLACE
                : BRUSH_PART_MODE_ADD
            }
            onChange={(e, value) => {
              if (value) dispatch(setTemplateBrushPartMode(value));
            }}
          >
            <ToggleButton
              value={BRUSH_PART_MODE_ADD}
              sx={{ py: 0.25, px: 1, textTransform: "none" }}
            >
              {templateBrushPartModeAddS}
            </ToggleButton>
            <ToggleButton
              value={BRUSH_PART_MODE_REPLACE}
              sx={{ py: 0.25, px: 1, textTransform: "none" }}
            >
              {templateBrushPartModeReplaceS}
            </ToggleButton>
          </ToggleButtonGroup>
        </Paper>
      )}
      {isTemplateBrush2d && !isTemplateBrushPart && (
        <Paper
          variant="outlined"
          sx={{
            p: 1,
            borderRadius: 1,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <Typography variant="body2">{templateBrushSwitchS}</Typography>
            <Box
              sx={{
                px: 0.5,
                py: 0,
                borderRadius: 0.5,
                bgcolor: "action.hover",
                color: "text.secondary",
                fontSize: "0.65rem",
                fontWeight: 600,
                lineHeight: 1.4,
              }}
            >
              D
            </Box>
          </Box>
          <Switch
            size="small"
            checked={Boolean(templateBrushDuplicateTarget)}
            onChange={(e) =>
              dispatch(setTemplateBrushDuplicateTarget(e.target.checked))
            }
          />
        </Paper>
      )}
      {isSurfaceCut && !isThreedToggledEditor && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {surfaceCutS}
        </Box>
      )}
      {enabledDrawingMode === BOUNDARY_DETECT_MODE && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {boundaryDetectS}
        </Box>
      )}
      {enabledDrawingMode === HIGHLIGHT_VECTORIZE_MODE && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {highlightVectorizeS}
        </Box>
      )}
      {enabledDrawingMode === "CUT_SEGMENT" && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          Cliquez sur un segment pour le supprimer
        </Box>
      )}
      {enabledDrawingMode === "ISOLATE_SEGMENT" && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {"Cliquez sur un segment pour l'isoler (coupe à ses deux extrémités)"}
        </Box>
      )}
      {enabledDrawingMode === "SPLIT_POLYLINE_CLICK" && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {"Cliquez sur un point le long d'une polyligne pour la couper en 2"}
        </Box>
      )}
      {enabledDrawingMode === "JOIN_ANNOTATIONS" && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {"Dessinez un rectangle autour des extrémités à raccorder"}
        </Box>
      )}
      {enabledDrawingMode === "JOIN_ANNOTATIONS" && (
        <Paper
          variant="outlined"
          sx={{
            p: 1,
            borderRadius: 1,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2">Fusionner si possible</Typography>
          <Switch
            size="small"
            checked={Boolean(joinMergeIfPossible)}
            onChange={(e) => dispatch(setJoinMergeIfPossible(e.target.checked))}
          />
        </Paper>
      )}
      {enabledDrawingMode === "CHAT_REPAIR" && (
        <Box
          sx={{
            px: 1.5,
            py: 1.5,
            borderRadius: 1,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: "0.875rem",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          {"Dessinez un rectangle autour de la zone à réparer (2 clics)"}
        </Box>
      )}
      {/* The locate flow (clone on a vertical base map) is 2D only; a new
          mark is drawn in 3D too. */}
      {isSectionMarkDraw &&
        (!isThreedToggledEditor || !isSectionMarkLocate) && (
          <SectionBaseMapLinkDrawingHelper />
        )}
      {/* Typed length / dimension constraints of the armed mode (rectangle
          sides, segment length, radius, cut distance) — null otherwise. */}
      {!isSectionMarkLocate && <SectionDrawingConstraints />}
      {/* Rectangle drawn in 3D (template / "Dessin"): the axis its plane is
          normal to (N). Not "Coupe face": that rectangle lives on its face. */}
      {showRectangleNormalAxis && <SectionRectangleNormalAxis />}
      {/* « Gabarit » switch (G): a templateless line / surface draw takes the
          template of the annotation under its first click — 2D only, null
          otherwise. */}
      {!isThreedToggledEditor && <SectionDrawingTemplatePick />}
      {/* « Marches »: N steps placed by the next click (click-drawn paths,
          2D and 3D) — null otherwise. */}
      <SectionDrawingSteps />
      {/* `*N` repetition of the pattern just drawn (click-drawn paths,
          2D and 3D) — null otherwise. */}
      <SectionDrawingPatternRepeat />
      {/* Image detections are 2D only; the hover detection of a closed zone
          (surface drawn by clicks) reads the annotations, so it also runs in
          the 3D editor (useSurfaceHoverDetectThreed). */}
      {showSmartDetectCard &&
        (!isThreedToggledEditor || enabledDrawingMode === "POLYGON_CLICK") && (
          <CardSmartDetect />
        )}
      {/* « Détection au survol » switch (S): the wall drawn by the vectors of the
          base map under the cursor — null without vectors or for the tools
          that do not draw a line. */}
      {!isThreedToggledEditor && <SectionAutoLineHover />}
      {enabledDrawingMode === "SURFACE_DROP" && <SectionSurfaceDropOptions />}
      {enabledDrawingMode === "ROOM_CLICK" && <SectionRoomOptions />}
      {enabledDrawingMode === COLOR_DETECT_MODE && (
        <SectionColorDetectOptions />
      )}
      {enabledDrawingMode === HIGHLIGHT_VECTORIZE_MODE && (
        <SectionHighlightVectorizeOptions />
      )}
      {/* « Dessin libre »: shape the trace becomes at the commit (F) */}
      {!isThreedToggledEditor && isFreehandDrawingMode(enabledDrawingMode) && (
        <SectionFreehandOptions />
      )}
      {enabledDrawingMode === BOUNDARY_DETECT_MODE && (
        <SectionHighlightVectorizeOptions
          showShape={false}
          hint={boundaryDetectBrushHintS}
        />
      )}
      {/* « Ne pas découper » of the opening / surface cut tools — null
          otherwise. */}
      {!isThreedToggledEditor && <SectionHeightCutDrawingOptions />}
      {/* Commit options of the surface tools, one white card (same gauge as
          the cards above). */}
      {(showAutoMerge || showAvoidVisibleAnnotations || showAutoOffsets) && (
        <Paper
          variant="outlined"
          sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
        >
          {showAutoMerge && (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 0.5,
                py: 0.25,
              }}
            >
              <Typography variant="body2" sx={{ flex: 1 }}>
                Fusion automatique
              </Typography>
              <Switch
                size="small"
                checked={Boolean(autoMergeOnCommit)}
                onChange={(e) =>
                  dispatch(setAutoMergeOnCommit(e.target.checked))
                }
              />
            </Box>
          )}
          {showAvoidVisibleAnnotations && (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 0.5,
                py: 0.25,
              }}
            >
              <Typography variant="body2" sx={{ flex: 1 }}>
                Eviter les annotations visibles
              </Typography>
              <Switch
                size="small"
                checked={Boolean(avoidVisibleAnnotationsOnCommit)}
                onChange={(e) =>
                  dispatch(setAvoidVisibleAnnotationsOnCommit(e.target.checked))
                }
              />
            </Box>
          )}
          {showAutoOffsets && (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 0.5,
                py: 0.25,
              }}
            >
              <Typography variant="body2" sx={{ flex: 1 }}>
                Rampe auto
              </Typography>
              <ShortcutBadge>O</ShortcutBadge>
              <Switch
                size="small"
                checked={Boolean(autoOffsetsOnCommit)}
                onChange={(e) =>
                  dispatch(setAutoOffsetsOnCommit(e.target.checked))
                }
              />
            </Box>
          )}
        </Paper>
      )}
      {isSectionMarkLocate && !isThreedToggledEditor && (
        <SwitchBaseMapLinkAdaptScale />
      )}
      <SectionShortcutHelpers
        shortcuts={
          isThreedToggledEditor
            ? threedShortcuts
            : isTemplateBrush2d
              ? TEMPLATE_BRUSH_2D_SHORTCUTS
              : isSurfaceCut
                ? SURFACE_CUT_SHORTCUTS
                : isSectionMarkDraw
                  ? SECTION_MARK_SHORTCUTS
                  : enabledDrawingMode === HIGHLIGHT_VECTORIZE_MODE
                    ? HIGHLIGHT_VECTORIZE_SHORTCUTS
                    : enabledDrawingMode === BOUNDARY_DETECT_MODE
                      ? BOUNDARY_DETECT_SHORTCUTS
                      : isFreehandDrawingMode(enabledDrawingMode)
                        ? FREEHAND_SHORTCUTS
                        : undefined
        }
      />
    </Box>
  );
}
