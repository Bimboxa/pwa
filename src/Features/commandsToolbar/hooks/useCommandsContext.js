import { useMemo, useRef } from "react";
import { useSelector } from "react-redux";

import {
  selectSelectedItem,
  selectSelectedItems,
  selectSelectedPartIds,
  selectSelectedPointIds,
} from "Features/selection/selectionSlice";
import { selectSelectedTraceBaseMapId } from "Features/baseMapTraces/baseMapTracesSlice";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { selectIsSectionBaseMapPlacementActive } from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import {
  selectAnchorNetworksVisible,
  selectShowConnectedAnnotationsOnly,
} from "Features/anchorNetworks/anchorNetworksSlice";
import {
  selectShowOffsetZones,
  selectShowSectionMarks,
} from "Features/popperMapListings/popperMapListingsSlice";
import { selectHiddenAnnotationTemplateIdSet } from "Features/scopeVisibility/selectors/scopeVisibilitySelectors";
import { selectIsBlankBaseMapPlacementActive } from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import { selectIsRevolveActive } from "Features/threedRevolve/revolveSlice";
import { selectIsRectOpeningActive } from "Features/threedRectOpening/rectOpeningSlice";
import { selectReferencePointPlacementActive } from "Features/referencePoints/utils/referencePointPlacement";
import { selectBaseMapPointHeightPickingActive } from "Features/baseMapPointHeight/utils/baseMapPointHeightPicking";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectSubtractPickAnnotationId } from "Features/mapEditor/utils/subtractPickMode";
import { selectSweepPickAnnotationId } from "Features/mapEditor/utils/sweepPickMode";
import selectEffectiveInteractionMode from "Features/popperMapListings/utils/selectEffectiveInteractionMode";
import selectActiveThreedTool from "Features/threedDrawing/utils/selectActiveThreedTool";
import { selectOffsetZoneMoveActive } from "Features/offsetZones/offsetZoneMoveSlice";
import { getFaceCutLockedPart } from "Features/threedFaceCut/utils/resolveFaceCutLockedFace";
import {
  MESH3D_EDGE_PART,
  MESH3D_FACE_PART,
  getSelectedMesh3dParts,
} from "Features/annotationMesh3d/utils/mesh3dPartIds";
import { isAxesFrameDefault } from "Features/threedEditor/constants/axesDisplay";
import { LEVEL_PLANES_TEMPLATE_ID } from "Features/annotations/utils/templatelessAnnotations";

import {
  selectActiveNomenclatureId,
  selectShowNomenclatures,
} from "Features/annotationNomenclatures/annotationNomenclaturesSlice";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import { useOverlayFootprints } from "Features/baseMapOverlays/services/overlayFootprintsStore";
import { useDisplayedBaseMapOverlaysCount } from "Features/baseMapsCompare/services/displayedBaseMapOverlaysStore";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import { resolveSelectedAnnotationPart } from "Features/annotations/hooks/useSelectedAnnotationPart";
import useAnnotationPermissions from "Features/mapEditor/hooks/useAnnotationPermissions";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import { selectDisabledModuleKeys } from "Features/scopeConfig/utils/scopeConfigSelectors";
import useDrawingToolsAvailability from "./useDrawingToolsAvailability";

import { EDITOR_2D, EDITOR_3D } from "../constants/commandEditors";
import { getToolTypeForDrawingMode } from "../utils/startToolGroupDraw";

export const READ_ONLY_REASON = "Lecture seule";
export const SELECTION_LOADING_REASON = "Chargement des annotations…";

// Selected annotation ids, in selection order (labels resolve to their
// annotation, like useSelectedAnnotation).
export function getSelectedAnnotationIds(selectedItems) {
  const ids = [];
  selectedItems.forEach((item) => {
    let id = null;
    if (item?.type === "ANNOTATION_LABEL") id = item.annotationId;
    else if (item?.nodeType === "ANNOTATION") id = item.nodeId;
    if (typeof id === "string" && id.startsWith("label::"))
      id = id.replace("label::", "");
    if (id && !ids.includes(id)) ids.push(id);
  });
  return ids;
}

// ---------------------------------------------------------------------------
// useCommandsContext — the ONE context object (`ctx`) every command of the
// toolbar reads in getState / run / Button: displayed editor and module,
// interaction modes, the resolved selection (annotations, single annotation
// with its template, sub-part, locked face), the main base map and its scale,
// the edit permissions, the armed draw / 3D tool, the view toggles.
//
// Built once per toolbar render (memoised) so the ~50 commands share a single
// useAnnotationsV2 / useMainBaseMap / useAnnotationPermissions instead of
// mounting their own (the former IconButtonXxx each did). `enabled` turns the
// annotations query off while the toolbar is hidden.
// ---------------------------------------------------------------------------
export default function useCommandsContext({ enabled = true } = {}) {
  // data — editor / module

  const viewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const isThreedEditor = isThreedFamilyViewerKey(effectiveViewerKey);
  const editor = isThreedEditor ? EDITOR_3D : EDITOR_2D;

  const interactionMode = useSelector(
    (s) => s.popperMapListings.interactionMode
  );
  const effectiveInteractionMode = useSelector(selectEffectiveInteractionMode);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  // Active listing of the Dessin panel / popper (« Détection auto »).
  const selectedListingId = useSelector((s) => s.listings.selectedListingId);
  // Organisation configuration: what the commands gated by it are offered
  // from (command.isOffered — utils/getCommandState).
  const appConfig = useSelector((s) => s.appConfig.value);
  // Infos bar hidden by its toolbar toggle (Features/comments).
  const commentsBarHidden = useSelector((s) => s.comments.barHidden);
  // Infos module enabled in the scope: the toggle of the infos bar is then
  // offered in the other modules too.
  const commentsModuleEnabled = useSelector(
    (s) => !selectDisabledModuleKeys(s).includes("COMMENTS")
  );
  const { showDrawingTools, isLocateBusinessObjectMode, locateBusinessObject } =
    useDrawingToolsAvailability();

  // data — modes

  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const newAnnotation = useSelector((s) => s.annotations.newAnnotation);
  const selectedToolKeyByTemplateId = useSelector(
    (s) => s.mapEditor.selectedToolKeyByTemplateId
  );
  const templatelessDrawingShape = useSelector(
    (s) => s.mapEditor.templatelessDrawingShape
  );
  const activeThreedTool = useSelector(selectActiveThreedTool);
  const offsetZoneMoveActive = useSelector(selectOffsetZoneMoveActive);
  // Base map trace selected in the 2D editor (Features/baseMapTraces).
  const selectedTraceBaseMapId = useSelector(selectSelectedTraceBaseMapId);
  // « Vue de l'élévation »: preview popper pinned / traces to preview.
  const elevationViewPinned = useSelector(
    (s) => s.baseMapTraces.elevationViewPinned
  );
  const hasBaseMapTraces = useSelector(
    (s) => s.baseMapTraces.previewBaseMapIds.length > 0
  );
  // Tool of the meshing mode (Maillage module), null while the mode is off.
  const meshingTool = useSelector((s) =>
    s.threedEditor.meshingMode.active ? s.threedEditor.meshingMode.tool : null
  );
  const pasteClipboard = useSelector((s) =>
    Boolean(s.mapEditor.pasteClipboard)
  );
  const subtractPickAnnotationId = useSelector(selectSubtractPickAnnotationId);
  const subtractSourceAnnotationId = useSelector(
    (s) => s.mapEditor.subtractSourceAnnotationId
  );
  const subtractTargetAnnotationId = useSelector(
    (s) => s.mapEditor.subtractTargetAnnotationId
  );
  const anchorSourceAnnotationId = useSelector(
    (s) => s.mapEditor.anchorSourceAnnotationId
  );
  const sweepProfileAnnotationId = useSelector(selectSweepPickAnnotationId);
  const smartDetectEnabled = useSelector((s) =>
    Boolean(s.mapEditor.smartDetectEnabled)
  );
  const walkActive = useSelector((s) => s.threedEditor.walkMode.active);
  const moveAnnotationModeActive = useSelector(
    (s) => s.threedEditor.moveAnnotationMode.active
  );
  // « Comparer les fonds de plan » (COMPARE_BASE_MAPS_*): slider axis, and
  // the number of base maps overlaid on the main one in the 2D editor.
  const baseMapsCompareAxis = useSelector(
    (s) => s.viewers.baseMapsCompareAxis
  );
  const displayedBaseMapOverlaysCount = useDisplayedBaseMapOverlaysCount();
  // « Afficher les traits de coupe » (TOGGLE_SECTION_LINES).
  const showSectionMarks = useSelector(selectShowSectionMarks);
  // « Afficher les zones décalées » (TOGGLE_OFFSET_ZONES).
  const showOffsetZones = useSelector(selectShowOffsetZones);
  // Nomenclatures (TOGGLE_NOMENCLATURES / ADD_NOMENCLATURE_ITEM).
  const showNomenclatures = useSelector(selectShowNomenclatures);
  const activeNomenclatureId = useSelector(selectActiveNomenclatureId);
  // Anchor networks (TOGGLE_ANCHOR_NETWORKS / MANAGE_ANCHOR_NETWORKS).
  const anchorNetworksVisible = useSelector(selectAnchorNetworksVisible);
  const showConnectedAnnotationsOnly = useSelector(
    selectShowConnectedAnnotationsOnly
  );
  // « Afficher les plans de niveau » (TOGGLE_LEVEL_PLANES).
  const showLevelPlanes = useSelector(
    (s) => !selectHiddenAnnotationTemplateIdSet(s).has(LEVEL_PLANES_TEMPLATE_ID)
  );
  // « + fond de plan » of a section mark armed (Features/baseMapLinks).
  const sectionBaseMapPlacementActive = useSelector(
    selectIsSectionBaseMapPlacementActive
  );
  // « Ajouter un fond de plan (page blanche) » armed (3D editor).
  const blankBaseMapPlacementActive = useSelector(
    selectIsBlankBaseMapPlacementActive
  );
  // « Révolution » command (Features/threedRevolve).
  const revolveActive = useSelector(selectIsRevolveActive);
  // « Ouverture rectangulaire » command (Features/threedRectOpening).
  const rectOpeningActive = useSelector(selectIsRectOpeningActive);
  const moveBaseMapModeActive = useSelector(
    (s) => s.threedEditor.moveBaseMapMode.active
  );
  const moveBaseMapNormalOnly = useSelector(
    (s) => s.threedEditor.moveBaseMapMode.normalOnly
  );
  const rotateBaseMapModeActive = useSelector(
    (s) => s.threedEditor.rotateBaseMapMode.active
  );
  const axesPlacementModeActive = useSelector(
    (s) => s.threedEditor.axesPlacementMode.active
  );
  // « Repère local » (Features/blocks): the block whose local frame the
  // placement tool is moving (null = the user frame), and whether the local
  // frames are drawn in the scene.
  const axesPlacementBlockId = useSelector(
    (s) => s.threedEditor.axesPlacementMode.blockId
  );
  const blockLocalFrameVisible = useSelector(
    (s) => s.threedEditor.blockLocalFrame.visible
  );
  // « Point de repère » placement armed in the displayed editor.
  const referencePointPlacementActive = useSelector((s) =>
    selectReferencePointPlacementActive(s)
  );
  // « Altitude d'un point du fond de plan » armed in either editor.
  const baseMapPointHeightPickingActive = useSelector(
    selectBaseMapPointHeightPickingActive
  );
  // « Repère » group: visibility of the in-scene axes + "already at the
  // world origin, no rotation" (disables « Réinitialiser »).
  const axesSettings = useSelector((s) => s.threedEditor.axesSettings);
  const showSceneAxes = Boolean(axesSettings?.showSceneAxes);
  const axesFrameIsDefault = isAxesFrameDefault(axesSettings ?? {});

  // data — view toggles (mapEditorSlice)

  const wrapperMode = useSelector((s) => Boolean(s.mapEditor.wrapperMode));
  const showSegmentCotes = useSelector((s) =>
    Boolean(s.mapEditor.showSegmentCotes)
  );
  const segmentDragEnabled = useSelector((s) =>
    Boolean(s.mapEditor.segmentDragEnabled)
  );
  const anglesLocked = useSelector((s) => Boolean(s.mapEditor.anglesLocked));

  // data — selection

  const selectedItems = useSelector(selectSelectedItems);
  const selectedItem = useSelector(selectSelectedItem);
  const selectedPartIds = useSelector(selectSelectedPartIds);
  const selectedPointIds = useSelector(selectSelectedPointIds);

  // withForeignFootprints / withRevolutionFootprints: a footprint is
  // selectable on the plan, so the commands must be able to resolve it.
  const queriedAnnotations = useAnnotationsV2({
    caller: "CommandsToolbar",
    withForeignFootprints: true,
    withRevolutionFootprints: true,
    // Section marks (Fonds de plan / Dessin modules — dropped elsewhere).
    includeBaseMapLinks: true,
    enabled,
  });
  // ... as are the "overlay::" footprints (annotations of the other base
  // maps displayed on the main one), synthesized by the 2D editor.
  const overlayFootprints = useOverlayFootprints();
  const annotations = useMemo(
    () =>
      overlayFootprints.length > 0 && enabled
        ? [...(queriedAnnotations ?? []), ...overlayFootprints]
        : queriedAnnotations,
    [queriedAnnotations, overlayFootprints, enabled]
  );
  const annotationTemplates = useAnnotationTemplates({ skip: !enabled });

  // data — base map / permissions

  const baseMap = useMainBaseMap();
  const meterByPx = baseMap?.getMeterByPx?.() ?? baseMap?.meterByPx;
  const hasScale = Number.isFinite(meterByPx) && meterByPx > 0;
  const isVerticalBaseMap = baseMap?.orientation === "VERTICAL";
  // Scope without any base map (same test as NoBaseMapHint: none
  // visible in the scope; undefined while the query loads): the commands
  // tagged DRAWING_COMMAND are left out (utils/getCommandState).
  const { value: baseMaps } = useBaseMaps();
  const hasNoBaseMap =
    Boolean(selectedScopeId) &&
    Array.isArray(baseMaps) &&
    baseMaps.length === 0;

  const { canEditAnnotation } = useAnnotationPermissions({ annotations });
  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();

  // helpers — resolved selection

  const selectedAnnotationIds = useMemo(
    () => getSelectedAnnotationIds(selectedItems),
    [selectedItems]
  );
  const selectedAnnotationIdsKey = selectedAnnotationIds.join("|");

  const selectedAnnotations = useMemo(() => {
    if (!annotations?.length || selectedAnnotationIds.length === 0) return [];
    const byId = new Map(annotations.map((a) => [a.id, a]));
    return selectedAnnotationIds.map((id) => byId.get(id)).filter(Boolean);
  }, [annotations, selectedAnnotationIdsKey]);

  const selectedAnnotation = useMemo(() => {
    if (selectedAnnotations.length !== 1) return null;
    const a = selectedAnnotations[0];
    const annotationTemplate = annotationTemplates?.find(
      (t) => t.id === a.annotationTemplateId
    );
    return annotationTemplate ? { ...a, annotationTemplate } : a;
  }, [selectedAnnotations, annotationTemplates]);

  const selectedPart = useMemo(
    () =>
      resolveSelectedAnnotationPart({
        annotation: selectedAnnotation,
        selectedItem,
        selectedPartIds,
        selectedPointIds,
        meterByPx,
      }),
    [
      selectedAnnotation,
      selectedItem,
      selectedPartIds,
      selectedPointIds,
      meterByPx,
    ]
  );

  // Exactly one selected face of a mesh annotation (3D) — same rule as the
  // face cut lock. A fresh object each call: computed here, not in a selector.
  const facePart = useMemo(
    () =>
      getFaceCutLockedPart({
        selection: { selectedItems, selectedPartIds },
      }),
    [selectedItems, selectedPartIds]
  );

  // Faces / edges selected in 3D on the single selected annotation (the
  // block of a double-click, shift+clicks…): what « Dupliquer » turns into
  // surfaces / lines. Null without any.
  const mesh3dParts = useMemo(() => {
    if (selectedAnnotationIds.length !== 1) return null;
    const parts = getSelectedMesh3dParts(selectedItems[0], selectedPartIds);
    if (!parts.length) return null;
    return {
      annotationId: selectedAnnotationIds[0],
      faceIndices: parts
        .filter((part) => part.partType === MESH3D_FACE_PART)
        .map((part) => part.faceIndex),
      edges: parts
        .filter((part) => part.partType === MESH3D_EDGE_PART)
        .map((part) => [part.a, part.b]),
    };
  }, [selectedAnnotationIds, selectedItems, selectedPartIds]);

  // Selected items name annotations the query has not delivered (yet): the
  // selection commands stay disabled with a neutral reason instead of
  // concluding the annotations are gone (useAnnotationsV2 returns [] while
  // loading).
  const annotationsLoading =
    selectedAnnotationIds.length > 0 && selectedAnnotations.length === 0;

  // Every selected annotation is editable by the current user (silent
  // probes: no toast) and the scope is not read-only.
  const selectionEditable = useMemo(() => {
    if (isReadOnlyScope || viewerMode) return false;
    return selectedAnnotations.every((a) =>
      canEditAnnotation(a.id, { silent: true })
    );
  }, [selectedAnnotations, canEditAnnotation, isReadOnlyScope, viewerMode]);
  const readOnly = Boolean(isReadOnlyScope || viewerMode);

  // Latest context object, exposed through a ref for the hotkey listener.
  const ctx = useMemo(
    () => ({
      // editor / module
      viewerKey,
      effectiveViewerKey,
      isThreedEditor,
      editor,
      interactionMode,
      effectiveInteractionMode,
      viewerMode,
      selectedScopeId,
      selectedListingId,
      showDrawingTools,
      isLocateBusinessObjectMode,
      locateBusinessObject,
      // modes
      enabledDrawingMode,
      activeToolType: getToolTypeForDrawingMode(enabledDrawingMode),
      isTemplatelessDraft: Boolean(
        enabledDrawingMode && newAnnotation?.isTemplateless
      ),
      // « Crayon » draft (DRAW_PENCIL), a templateless line draft too.
      isPencilDraft: Boolean(enabledDrawingMode && newAnnotation?.isPencil),
      // Nomenclature draft (CREATE_NOMENCLATURE), a templateless table draft.
      isNomenclatureDraft: Boolean(
        enabledDrawingMode && newAnnotation?.nomenclature
      ),
      // Level plane draft (DRAW_LEVEL_PLANE), a templateless surface draft.
      isLevelPlaneDraft: Boolean(
        enabledDrawingMode && newAnnotation?.isLevelPlane
      ),
      // Type of the armed draft (DRAW_CUT_LINE tells its own draft apart
      // from the « Dessin » shapes).
      newAnnotationType: newAnnotation?.type ?? null,
      // Offset zone draft armed by « Dessiner une zone décalée ».
      isOffsetZoneDraft: Boolean(newAnnotation?.isOffsetZone),
      // Anchor network draft armed by « Dessiner un réseau de points
      // d'ancrage ».
      isAnchorNetworkDraft: Boolean(newAnnotation?.isAnchorNetwork),
      anchorNetworksVisible,
      showConnectedAnnotationsOnly,
      // CUT_LINE draft armed by « Plan de coupe » (DRAW_CUT_PLANE).
      isCutPlaneDraft: Boolean(newAnnotation?.cutPlane),
      // CUT_LINE draft armed by « Segment de coupe » (DRAW_CUT_SEGMENT).
      isCutSegmentDraft: Boolean(newAnnotation?.cutSegment),
      // … of kind "ANGLE": armed by « Coupe par angle » (DRAW_CUT_ANGLE).
      isCutAngleDraft:
        Boolean(newAnnotation?.cutPlane) &&
        newAnnotation?.cutPlaneKind === "ANGLE",
      selectedToolKeyByTemplateId: selectedToolKeyByTemplateId ?? {},
      templatelessDrawingShape,
      activeThreedTool,
      offsetZoneMoveActive,
      selectedTraceBaseMapId,
      elevationViewPinned,
      hasBaseMapTraces,
      meshingTool,
      moveAnnotationModeActive,
      moveBaseMapModeActive,
      moveBaseMapNormalOnly,
      sectionBaseMapPlacementActive,
      showSectionMarks,
      baseMapsCompareAxis,
      displayedBaseMapOverlaysCount,
      showOffsetZones,
      showNomenclatures,
      activeNomenclatureId,
      showLevelPlanes,
      blankBaseMapPlacementActive,
      revolveActive,
      rectOpeningActive,
      rotateBaseMapModeActive,
      axesPlacementModeActive,
      axesPlacementBlockId,
      blockLocalFrameVisible,
      referencePointPlacementActive,
      baseMapPointHeightPickingActive,
      showSceneAxes,
      appConfig,
      axesFrameIsDefault,
      pasteClipboard,
      subtractPickAnnotationId,
      subtractSourceAnnotationId,
      subtractTargetAnnotationId,
      anchorSourceAnnotationId,
      sweepProfileAnnotationId,
      smartDetectEnabled,
      walkActive,
      // view toggles
      wrapperMode,
      showSegmentCotes,
      segmentDragEnabled,
      anglesLocked,
      // selection
      selectedItems,
      selectedPartIds,
      selectedPointIds,
      selectedAnnotationIds,
      annotations: annotations ?? [],
      selectedAnnotations,
      selectedAnnotation,
      selectedPart,
      facePart,
      mesh3dParts,
      annotationsLoading,
      // base map
      baseMap,
      meterByPx,
      hasScale,
      isVerticalBaseMap,
      hasNoBaseMap,
      // permissions
      canEditAnnotation,
      selectionEditable,
      readOnly,
      readOnlyReason: READ_ONLY_REASON,
      // comments module
      commentsBarHidden,
      commentsModuleEnabled,
    }),
    [
      viewerKey,
      effectiveViewerKey,
      isThreedEditor,
      editor,
      interactionMode,
      effectiveInteractionMode,
      viewerMode,
      selectedScopeId,
      selectedListingId,
      showDrawingTools,
      isLocateBusinessObjectMode,
      locateBusinessObject?.businessObjectId,
      locateBusinessObject?.listingId,
      enabledDrawingMode,
      newAnnotation?.isTemplateless,
      newAnnotation?.isPencil,
      newAnnotation?.isLevelPlane,
      newAnnotation?.type,
      newAnnotation?.isOffsetZone,
      newAnnotation?.isAnchorNetwork,
      anchorNetworksVisible,
      showConnectedAnnotationsOnly,
      selectedToolKeyByTemplateId,
      templatelessDrawingShape,
      activeThreedTool,
      offsetZoneMoveActive,
      selectedTraceBaseMapId,
      elevationViewPinned,
      hasBaseMapTraces,
      meshingTool,
      moveAnnotationModeActive,
      moveBaseMapModeActive,
      moveBaseMapNormalOnly,
      sectionBaseMapPlacementActive,
      showSectionMarks,
      baseMapsCompareAxis,
      displayedBaseMapOverlaysCount,
      showOffsetZones,
      showNomenclatures,
      activeNomenclatureId,
      showLevelPlanes,
      blankBaseMapPlacementActive,
      revolveActive,
      rectOpeningActive,
      rotateBaseMapModeActive,
      axesPlacementModeActive,
      axesPlacementBlockId,
      blockLocalFrameVisible,
      referencePointPlacementActive,
      baseMapPointHeightPickingActive,
      showSceneAxes,
      appConfig,
      axesFrameIsDefault,
      pasteClipboard,
      subtractPickAnnotationId,
      subtractSourceAnnotationId,
      subtractTargetAnnotationId,
      anchorSourceAnnotationId,
      sweepProfileAnnotationId,
      smartDetectEnabled,
      walkActive,
      wrapperMode,
      showSegmentCotes,
      segmentDragEnabled,
      anglesLocked,
      selectedItems,
      selectedPartIds,
      selectedPointIds,
      selectedAnnotationIds,
      annotations,
      selectedAnnotations,
      selectedAnnotation,
      selectedPart,
      facePart,
      mesh3dParts,
      annotationsLoading,
      baseMap,
      meterByPx,
      hasScale,
      isVerticalBaseMap,
      hasNoBaseMap,
      canEditAnnotation,
      selectionEditable,
      readOnly,
      commentsBarHidden,
      commentsModuleEnabled,
    ]
  );

  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  return { ctx, ctxRef };
}
