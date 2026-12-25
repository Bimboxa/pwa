import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch } from "react-redux";

import db from "App/db/db";

import usePanelResize from "Features/layout/hooks/usePanelResize";
import PanelFooter from "Features/layout/components/PanelFooter";
import {
  setCanTransformNode,
  setWrapperMode,
} from "Features/mapEditor/mapEditorSlice";
import {
  clearSelection,
  clearSelectedPartIds,
  clearSelectedPointIds,
  setSelectedPartIds,
  setSubSelection,
} from "Features/selection/selectionSlice";

import stringifyAnnotationData from "../utils/stringifyAnnotationData";
import useSelectedAnnotation from "../hooks/useSelectedAnnotation";
import useSelectedAnnotationPart from "../hooks/useSelectedAnnotationPart";
import RowSweepSourcesRefresh from "./RowSweepSourcesRefresh";
import RowProfileLines from "./RowProfileLines";
import RowComponentItems from "Features/annotationComponents/components/RowComponentItems";
import DialogApplyComponentTemplate from "Features/annotationComponents/components/DialogApplyComponentTemplate";
import isComponentTemplate from "Features/annotationComponents/utils/isComponentTemplate";
import useDeleteAnnotation from "../hooks/useDeleteAnnotation";
import useAnnotationTemplateCandidates from "../hooks/useAnnotationTemplateCandidates";
import useChangeAnnotationTemplate from "../hooks/useChangeAnnotationTemplate";
import useUpdateAnnotation from "../hooks/useUpdateAnnotation";
import useHasThreedViewerPeer from "Features/threedEditor/hooks/useHasThreedViewerPeer";
import useNavigateThreedCameraToAnnotation from "Features/threedEditor/hooks/useNavigateThreedCameraToAnnotation";

import {
  Box,
  ButtonBase,
  Chip,
  IconButton,
  Menu,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  DragIndicator as GripIcon,
  ArrowDropDown as ArrowDropDownIcon,
  ThreeDRotation as ThreeDRotationIcon,
  BugReport as BugReportIcon,
  RestartAlt as ResetIcon,
  Close as CloseIcon,
} from "@mui/icons-material";

import AnnotationTemplateIcon from "./AnnotationTemplateIcon";
import ButtonCopyAnnotationStyle from "./ButtonCopyAnnotationStyle";
import AnnotationMeasurements from "./AnnotationMeasurements";
import ToolbarEditRevolutionAxis from "./ToolbarEditRevolutionAxis";
import ToolbarEditBaseMapLink from "./ToolbarEditBaseMapLink";
import ToolbarEditCote from "./ToolbarEditCote";
import ToolbarEditOffsetZone from "Features/offsetZones/components/ToolbarEditOffsetZone";
import ToolbarEditLevelPlane from "Features/levelPlanes/components/ToolbarEditLevelPlane";
import ToolbarEditRevolutionAxisPlacement from "./ToolbarEditRevolutionAxisPlacement";
import ToolbarAnnotationActions from "./ToolbarAnnotationActions";
import ButtonAnnotationBaseMap from "./ButtonAnnotationBaseMap";
import RowProcedureActionAuto from "Features/annotationsAuto/components/RowProcedureActionAuto";
import ToolbarPartGroupRow from "./ToolbarPartGroupRow";
import SelectorAnnotationTemplateVariantDense from "./SelectorAnnotationTemplateVariantDense";
import ChipLayerSelector from "Features/layers/components/ChipLayerSelector";
import ChipAnnotationGroupSelector from "Features/annotationGroups/components/ChipAnnotationGroupSelector";
import ChipBlockLink from "Features/blocks/components/ChipBlockLink";
import FieldAnnotationHeight from "./FieldAnnotationHeight";
import FieldAnnotationLabelDense from "./FieldAnnotationLabelDense";
import IconButtonToggleAnnotationShowLabel from "./IconButtonToggleAnnotationShowLabel";
import FieldAnnotationThickness from "./FieldAnnotationThickness";
import FieldAnnotationIsExtSwitch from "./FieldAnnotationIsExtSwitch";
import FieldAnnotationRevolutionSolidSwitch from "./FieldAnnotationRevolutionSolidSwitch";
import FieldsAnnotationDisc from "./FieldsAnnotationDisc";
import Shape3DSelector from "./Shape3DSelector";
import ToolbarEditForeignFootprint from "./ToolbarEditForeignFootprint";
import ToolbarEditBlockInstance from "Features/blocks/components/ToolbarEditBlockInstance";
import SectionZonesBandInToolbar from "Features/zonings/components/SectionZonesBandInToolbar";
import SectionLinkedBusinessObjectsInToolbar from "Features/businessObjects/components/SectionLinkedBusinessObjectsInToolbar";
import ToolbarEditGuideLine from "./ToolbarEditGuideLine";
import ToolbarEditIsoHeightLine from "./ToolbarEditIsoHeightLine";
import ToolbarEditInnerLine from "Features/innerLines/components/ToolbarEditInnerLine";
import ToolbarEditInnerZone from "Features/innerLines/components/ToolbarEditInnerZone";
import ToolbarEditProfileLine from "./ToolbarEditProfileLine";
import ToolbarEditLayoutLine from "./ToolbarEditLayoutLine";
import ToolbarEditSegment from "./ToolbarEditSegment";
import ToolbarEditHeightCut from "Features/heightCuts/components/ToolbarEditHeightCut";
import ToolbarEditPoint from "./ToolbarEditPoint";
import ToolbarEditCutLine from "Features/threedCutLines/components/ToolbarEditCutLine";
import ToolbarEditCutLinePoint from "Features/threedCutLines/components/ToolbarEditCutLinePoint";
import { CUT_LINE_LABEL } from "Features/threedCutLines/constants/cutLineStyle";
import ToolbarEditMesh3dParts from "Features/annotationMesh3d/components/ToolbarEditMesh3dParts";
import ToolbarEditSurfacePieces from "Features/threedFaceCut/components/ToolbarEditSurfacePieces";
import useSelectedSurfacePieces from "Features/threedFaceCut/hooks/useSelectedSurfacePieces";
import ToolbarEditMeshPaint from "Features/meshPaint/components/ToolbarEditMeshPaint";
import useSelectedMeshPaint from "Features/meshPaint/hooks/useSelectedMeshPaint";
import useSelectedMesh3dParts from "Features/annotationMesh3d/hooks/useSelectedMesh3dParts";

import getAnnotationColor from "../utils/getAnnotationColor";
import hasAnnotationSubLabel from "../utils/hasAnnotationSubLabel";
import getAnnotationAnglesCount, {
  getAnnotationEndsCount,
} from "../utils/getAnnotationAnglesCount";

// Properties toolbar of ONE selected annotation (template, measurements,
// height / offset / 3D shape fields, layer, delete). The annotation COMMANDS
// (Dupliquer, Évider, Découper, Simplifier…) live in the unified commands
// toolbar (Features/commandsToolbar).
export default function ToolbarEditAnnotation({ onDragStart }) {
  // Resize (bottom band, same mechanics as PopperMapListings). The toolbar
  // is centred in its popper: widthFactor 2 keeps the handle under the cursor.
  const paperRef = useRef(null);
  const {
    size,
    isAutoHeight,
    handleResizeMouseDown,
    fitContent,
    reset: resetSize,
  } = usePanelResize({ paperRef, widthFactor: 2 });
  const dispatch = useDispatch();

  // data

  const selectedAnnotation = useSelectedAnnotation();
  const part = useSelectedAnnotationPart();
  const hasPart = part && part.kind && part.kind !== "NONE";
  const mesh3dParts = useSelectedMesh3dParts();
  const surfacePieces = useSelectedSurfacePieces();
  const selectedMeshPaint = useSelectedMeshPaint();
  const deleteAnnotation = useDeleteAnnotation();
  const updateAnnotation = useUpdateAnnotation();
  const changeAnnotationTemplate = useChangeAnnotationTemplate();
  const hasThreedPeer = useHasThreedViewerPeer();
  const navigateThreedCamera = useNavigateThreedCameraToAnnotation();

  // Template candidates: same type for the dropdown (the clone candidates
  // live in CloneAnnotationFlow)
  const { candidates: sameTypeCandidates, listings: sameTypeListings } =
    useAnnotationTemplateCandidates(selectedAnnotation, {
      variant: "sameType",
    }) ?? {};

  // state

  const [templateAnchorEl, setTemplateAnchorEl] = useState(null);
  // component template picked in the menu, awaiting its items dialog
  const [pendingComponentTemplate, setPendingComponentTemplate] =
    useState(null);

  // helpers

  const isMixedPart = hasPart && part.kind === "MIXED";
  // Single segment (main or cut ring): the segment row carries the length,
  // so the generic measurements row is skipped for it.
  const isSegmentPart =
    hasPart && (part.kind === "SEGMENT" || part.kind === "CUT_SEG");
  // One vertex, or several vertices with no segment / cut alongside: the
  // point row (shape / offsets / reference point) applies to all of them.
  const isPointPart =
    hasPart &&
    (part.kind === "POINT" ||
      (isMixedPart && part.groups.every((g) => g.kind === "POINTS")));

  // Whole annotation: layer chip + delete. A sub-selection has no row (its
  // actions are commands of the unified toolbar).
  const showActionsRow = !hasPart;

  // Cut line (Maillage module, Features/threedCutLines): its own point row
  // and extension row; no height / thickness / 3D shape fields.
  const isCutLine = selectedAnnotation?.type === "CUT_LINE";

  const accentColor = getAnnotationColor(selectedAnnotation) || "#6366F1";

  // Template-locked fields (overrideFields): editing them is a no-op since the
  // template value wins on the next read, so we gray them out.
  const overrideFields =
    selectedAnnotation?.annotationTemplateProps?.overrideFields;
  const isLocked = (f) =>
    Array.isArray(overrideFields) && overrideFields.includes(f);
  const isPolylineOrStrip = ["POLYLINE", "STRIP"].includes(
    selectedAnnotation?.type
  );

  // True iff any vertex on the contour, any cut, or any innerPoint carries
  // a non-zero offsetBottom / offsetTop — i.e. the annotation has per-vertex
  // 3D custom offsets that the user can reset.
  const hasCustomOffsets = useMemo(() => {
    if (!selectedAnnotation) return false;
    const ringHas = (ring) =>
      (ring || []).some(
        (p) => (p?.offsetBottom ?? 0) !== 0 || (p?.offsetTop ?? 0) !== 0
      );
    if (ringHas(selectedAnnotation.points)) return true;
    if (Array.isArray(selectedAnnotation.cuts)) {
      for (const c of selectedAnnotation.cuts) {
        if (ringHas(c?.points)) return true;
      }
    }
    if (ringHas(selectedAnnotation.innerPoints)) return true;
    return false;
  }, [selectedAnnotation]);
  const label =
    selectedAnnotation?.templateLabel ||
    selectedAnnotation?.annotationTemplateProps?.label ||
    selectedAnnotation?.label ||
    "-";

  // useEffect

  useEffect(() => {
    dispatch(setWrapperMode(false));
    return () => {
      dispatch(setCanTransformNode(false));
      dispatch(setWrapperMode(false));
    };
  }, [selectedAnnotation?.id]);

  // handlers

  function handleTemplateDropdownClick(event) {
    event.stopPropagation();
    setTemplateAnchorEl(event.currentTarget);
  }

  function handleTemplateDropdownClose() {
    setTemplateAnchorEl(null);
  }

  async function handleTemplateChange(annotationTemplateId) {
    const template = sameTypeCandidates?.find(
      (t) => t.id === annotationTemplateId
    );
    // A component: its items are picked in a dialog before anything is
    // written (see DialogApplyComponentTemplate).
    if (
      isComponentTemplate(template) &&
      template.id !== selectedAnnotation?.annotationTemplateId
    ) {
      handleTemplateDropdownClose();
      setPendingComponentTemplate(template);
      return;
    }
    await changeAnnotationTemplate(selectedAnnotation, template);
    handleTemplateDropdownClose();
  }

  async function handleComponentTemplateConfirm(componentItemsEnabled) {
    await changeAnnotationTemplate(
      selectedAnnotation,
      pendingComponentTemplate,
      { componentItemsEnabled }
    );
    setPendingComponentTemplate(null);
  }

  function handleClearSubSelection() {
    dispatch(setSubSelection({ partId: null, partType: null, pointId: null }));
    dispatch(clearSelectedPartIds());
    dispatch(clearSelectedPointIds());
  }

  function handleRemoveGroup(group) {
    if (group.kind === "POINTS") {
      dispatch(clearSelectedPointIds());
      return;
    }
    if (group.kind === "SEGMENTS") {
      // Keep entries that are NOT segments / cut-segments
      const toRemove = new Set(group.items.map((i) => i.id));
      const next = (part?.partIds || []).filter((id) => !toRemove.has(id));
      dispatch(setSelectedPartIds(next));
      return;
    }
    if (group.kind === "CUTS") {
      const toRemove = new Set(group.items.map((i) => i.id));
      const next = (part?.partIds || []).filter((id) => !toRemove.has(id));
      dispatch(setSelectedPartIds(next));
      return;
    }
  }

  async function handleDeleteClick() {
    if (!selectedAnnotation?.id) return;
    await deleteAnnotation(selectedAnnotation.id);
    dispatch(clearSelection());
  }

  async function handleHeightChange(updatedAnnotation) {
    if (!updatedAnnotation?.id) return;
    await updateAnnotation({
      id: updatedAnnotation.id,
      height: updatedAnnotation.height,
    });
  }

  // LINEAR_LAYOUT: band width L (bar length, meters) — replaces the height
  // field in the geometry row.
  async function handleWidthChange(updatedAnnotation) {
    if (!updatedAnnotation?.id) return;
    await updateAnnotation({
      id: updatedAnnotation.id,
      width: updatedAnnotation.width,
    });
  }

  async function handleOffsetZChange(updatedAnnotation) {
    if (!updatedAnnotation?.id) return;
    await updateAnnotation({
      id: updatedAnnotation.id,
      offsetZ: updatedAnnotation.offsetZ,
    });
  }

  async function handleIsExtChange(checked) {
    if (!selectedAnnotation?.id) return;
    await updateAnnotation({ id: selectedAnnotation.id, isExt: checked });
  }

  async function handleRevolutionSolidChange(checked) {
    if (!selectedAnnotation?.id) return;
    await updateAnnotation({
      id: selectedAnnotation.id,
      shape3D: { ...(selectedAnnotation.shape3D ?? {}), solid: checked },
    });
  }

  async function handleStrokeWidthChange(updatedAnnotation) {
    if (!updatedAnnotation?.id) return;
    await updateAnnotation({
      id: updatedAnnotation.id,
      strokeWidth: updatedAnnotation.strokeWidth,
      strokeWidthUnit: updatedAnnotation.strokeWidthUnit,
    });
  }

  async function handleResetCustomOffsets() {
    if (!selectedAnnotation?.id) return;
    // Read the raw annotation: selectedAnnotation.points has been resolved
    // to pixel-space x/y, so we can't write it back without corrupting
    // geometry. The DB record carries the original normalized refs with the
    // inline offsetTop/offsetBottom we want to strip.
    const raw = await db.annotations.get(selectedAnnotation.id);
    if (!raw) return;

    const stripOffsets = (ring) =>
      (ring || []).map((ref) => {
        if (!ref) return ref;
        // eslint-disable-next-line no-unused-vars
        const { offsetTop, offsetBottom, ...rest } = ref;
        return rest;
      });

    const updates = { id: raw.id };
    if (Array.isArray(raw.points)) {
      updates.points = stripOffsets(raw.points);
    }
    if (Array.isArray(raw.cuts)) {
      updates.cuts = raw.cuts.map((c) => ({
        ...c,
        points: stripOffsets(c?.points),
      }));
    }
    if (Array.isArray(raw.innerPoints)) {
      updates.innerPoints = stripOffsets(raw.innerPoints);
    }

    await updateAnnotation(updates);
  }

  // A painted part (« Pinceau », db.meshPaints) selected on its host: the
  // toolbar shows the part, not the host. First: the paint stays selectable
  // while its host is hidden (no resolved annotation then).
  // (All hooks above have already run.)
  if (selectedMeshPaint.paintId) {
    return <ToolbarEditMeshPaint onDragStart={onDragStart} />;
  }
  // Revolution helpers are standalone, template-less annotations — render a
  // dedicated compact toolbar instead of the full template-centric UI below.
  if (selectedAnnotation?.type === "REVOLUTION_AXIS") {
    return <ToolbarEditRevolutionAxis onDragStart={onDragStart} />;
  }
  if (selectedAnnotation?.type === "REVOLUTION_AXIS_PLACEMENT") {
    return <ToolbarEditRevolutionAxisPlacement onDragStart={onDragStart} />;
  }
  // Section mark (Fonds de plan module): same rule — its own toolbar (label
  // + direction), on the plan as on the vertical base map it is located on.
  if (selectedAnnotation?.type === "BASE_MAP_LINK") {
    return <ToolbarEditBaseMapLink onDragStart={onDragStart} />;
  }
  // Cote: a measurement — compact toolbar (identity + delete).
  if (selectedAnnotation?.type === "COTE") {
    return <ToolbarEditCote onDragStart={onDragStart} />;
  }
  // Offset zone (Features/offsetZones): a template-less mask of the base
  // map — its own toolbar (name + shift).
  if (selectedAnnotation?.isOffsetZone) {
    return <ToolbarEditOffsetZone onDragStart={onDragStart} />;
  }
  // Level plane (Features/levelPlanes): a templateless height reference —
  // its own toolbar (name, surface / sous-face, height, fit of the walls).
  // A part of the plane selected (inner line, guide line, vertex, segment…):
  // the regular part toolbar below, exactly as on any POLYGON.
  if (selectedAnnotation?.isLevelPlane && !hasPart) {
    return <ToolbarEditLevelPlane onDragStart={onDragStart} />;
  }
  // Instance of a block (Features/blocks): it draws its block and carries no
  // geometry / template of its own — dedicated toolbar.
  if (selectedAnnotation?.type === "BLOCK_INSTANCE") {
    return <ToolbarEditBlockInstance onDragStart={onDragStart} />;
  }
  // Read-only projection of an annotation hosted by another base map: the only
  // meaningful action is to go and open the real one.
  if (selectedAnnotation?.isForeignFootprint) {
    return <ToolbarEditForeignFootprint onDragStart={onDragStart} />;
  }
  // Faces / edges of the annotation's mesh selected (3D): the toolbar shows
  // that selection, not the whole annotation.
  if (mesh3dParts.parts.length > 0) {
    return <ToolbarEditMesh3dParts onDragStart={onDragStart} />;
  }
  // Pieces of a surface host (lathe, shell…) selected (3D): same rule.
  if (surfacePieces.pieces.length > 0) {
    return <ToolbarEditSurfacePieces onDragStart={onDragStart} />;
  }

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}
    >
      <Paper
        ref={paperRef}
        elevation={6}
        sx={{
          borderRadius: 3,
          overflow: "hidden",
          minWidth: 230,
          // Explicit size once resized: the content scrolls, the bottom band
          // stays pinned (sticky).
          ...(size && {
            width: size.width,
            height: size.height,
            maxHeight: "100%",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
          }),
        }}
      >
        {/* Row 1 - Template selector (draggable) */}
        <Box
          onMouseDown={onDragStart}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            px: 1.25,
            py: 0.75,
            borderBottom: "1px solid",
            borderColor: "divider",
            cursor: "grab",
            userSelect: "none",
            "&:active": { cursor: "grabbing" },
          }}
        >
          <GripIcon
            fontSize="small"
            sx={{ color: "text.disabled", flexShrink: 0 }}
          />

          {isMixedPart ? (
            <>
              <Typography
                variant="body2"
                sx={{
                  flex: 1,
                  fontWeight: 600,
                  fontSize: "0.8rem",
                }}
              >
                Multi-sélection
              </Typography>
              <Tooltip title="Revenir à l'annotation entière">
                <IconButton
                  size="small"
                  onClick={handleClearSubSelection}
                  onMouseDown={(e) => e.stopPropagation()}
                  sx={{
                    flexShrink: 0,
                    color: "text.disabled",
                    "&:hover": {
                      bgcolor: "action.hover",
                      color: "text.primary",
                    },
                  }}
                >
                  <CloseIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            </>
          ) : hasPart ? (
            <>
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  fontSize: "0.7rem",
                  flexShrink: 0,
                }}
              >
                {part.captionFr}
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  flex: 1,
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  minWidth: 0,
                  color: "text.primary",
                }}
              >
                {part.label}
              </Typography>
              <Tooltip title="Revenir à l'annotation entière">
                <IconButton
                  size="small"
                  onClick={handleClearSubSelection}
                  onMouseDown={(e) => e.stopPropagation()}
                  sx={{
                    flexShrink: 0,
                    color: "text.disabled",
                    "&:hover": {
                      bgcolor: "action.hover",
                      color: "text.primary",
                    },
                  }}
                >
                  <CloseIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            </>
          ) : (
            <>
              <AnnotationTemplateIcon
                template={
                  selectedAnnotation?.annotationTemplate ||
                  selectedAnnotation ||
                  {}
                }
                size={16}
              />

              {isCutLine ? (
                // A cut line has no template: its own label ("L-01"), no
                // template selector.
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ fontWeight: 600, fontSize: "0.8rem", px: 0.5 }}
                >
                  {selectedAnnotation?.label || CUT_LINE_LABEL}
                </Typography>
              ) : (
                <Tooltip title="Changer le gabarit">
                  <ButtonBase
                    onClick={handleTemplateDropdownClick}
                    onMouseDown={(e) => e.stopPropagation()}
                    sx={{
                      minWidth: 0,
                      justifyContent: "flex-start",
                      gap: 0.5,
                      px: 0.5,
                      py: 0.25,
                      borderRadius: 1,
                      "&:hover": { bgcolor: "action.hover" },
                    }}
                  >
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 600,
                        fontSize: "0.8rem",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        minWidth: 0,
                      }}
                    >
                      {label}
                    </Typography>

                    <ArrowDropDownIcon
                      sx={{
                        fontSize: 20,
                        flexShrink: 0,
                        color: "text.disabled",
                      }}
                    />
                  </ButtonBase>
                </Tooltip>
              )}

              {/* Annotation name (committed on blur) + label show / hide */}
              {!isCutLine && selectedAnnotation && (
                <>
                  <FieldAnnotationLabelDense annotation={selectedAnnotation} />
                  {hasAnnotationSubLabel(selectedAnnotation) && (
                    <IconButtonToggleAnnotationShowLabel
                      annotation={selectedAnnotation}
                      locked={isLocked("showLabel")}
                    />
                  )}
                </>
              )}

              <Box sx={{ flex: 1, minWidth: 0 }} />

              <Tooltip title="Copy annotation data">
                <IconButton
                  size="small"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (selectedAnnotation) {
                      const data = stringifyAnnotationData(selectedAnnotation);
                      navigator.clipboard.writeText(data);
                    }
                  }}
                  sx={{
                    flexShrink: 0,
                    color: "text.disabled",
                    opacity: 0.4,
                    "&:hover": { opacity: 1, bgcolor: "action.hover" },
                  }}
                >
                  <BugReportIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>

              {hasThreedPeer && (
                <Tooltip title="Centrer la vue 3D sur l'annotation">
                  <IconButton
                    size="small"
                    onClick={() => navigateThreedCamera(selectedAnnotation)}
                    onMouseDown={(e) => e.stopPropagation()}
                    sx={{
                      flexShrink: 0,
                      color: "text.disabled",
                      "&:hover": {
                        bgcolor: "action.hover",
                        color: "text.primary",
                      },
                    }}
                  >
                    <ThreeDRotationIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}

              <ButtonCopyAnnotationStyle annotation={selectedAnnotation} />
            </>
          )}
        </Box>

        {/* Guide line edit row — slope (%) / ΔH (m) / inverser */}
        {hasPart && part.kind === "GUIDE" && (
          <ToolbarEditGuideLine accentColor={accentColor} />
        )}

        {/* Iso height line edit row — height (m) / delete */}
        {hasPart && part.kind === "ISO" && (
          <ToolbarEditIsoHeightLine accentColor={accentColor} />
        )}

        {/* Inner line edit row — end heights / isoHeight / delete */}
        {hasPart && part.kind === "INNER_LINE" && (
          <ToolbarEditInnerLine accentColor={accentColor} />
        )}

        {/* Inner zone edit row — height of the zone */}
        {hasPart && part.kind === "INNER_ZONE" && (
          <ToolbarEditInnerZone
            annotation={selectedAnnotation}
            part={part}
            accentColor={accentColor}
          />
        )}

        {/* Profile line edit row — open Élévation panel / delete */}
        {hasPart && part.kind === "PROFILE" && (
          <ToolbarEditProfileLine accentColor={accentColor} />
        )}

        {/* Layout line edit row — label / bars / delete */}
        {hasPart && part.kind === "LAYOUT_LINE" && (
          <ToolbarEditLayoutLine accentColor={accentColor} />
        )}

        {/* Opening / height face / height trace row — « Découper » switch,
            altitude delta, top / bottom side (null for other parts) */}
        {hasPart &&
          ["CUT", "HEIGHT_FACE", "HEIGHT_CUT"].includes(part.kind) && (
            <ToolbarEditHeightCut
              annotation={selectedAnnotation}
              part={part}
              accentColor={accentColor}
            />
          )}

        {/* Segment edit row — length / visible switch */}
        {isSegmentPart && (
          <ToolbarEditSegment annotation={selectedAnnotation} part={part} />
        )}

        {/* Point edit row — shape / 3D offsets / reference point (profile);
            a cut line vertex has its own row (« Stop ») */}
        {isPointPart &&
          (isCutLine ? <ToolbarEditCutLinePoint /> : <ToolbarEditPoint />)}

        {/* Cut line row — points count / recompute the extension */}
        {!hasPart && isCutLine && (
          <ToolbarEditCutLine annotation={selectedAnnotation} />
        )}

        {/* Group rows — only in MIXED mode (1 row per kind with key qty + remove) */}
        {isMixedPart && (
          <Box
            sx={{ py: 0.5, borderBottom: "1px solid", borderColor: "divider" }}
          >
            {part.groups.map((group) => (
              <ToolbarPartGroupRow
                key={group.kind}
                group={group}
                onRemove={() => handleRemoveGroup(group)}
              />
            ))}
          </Box>
        )}

        {/* Row 2 - 3D geometry props (height + offsetZ) — hidden when a part is selected (a cut line has none) */}
        {!hasPart && !isCutLine && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              px: 1.25,
              py: 0.25,
              gap: 0.5,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            {/* LINEAR_LAYOUT: the vertical height is meaningless — show the
                band width L (bar length) instead. */}
            {selectedAnnotation?.type === "LINEAR_LAYOUT" ? (
              <FieldAnnotationHeight
                annotation={selectedAnnotation}
                onChange={handleWidthChange}
                field="width"
                label="L"
                disabled={isLocked("width")}
                commitOnBlur
              />
            ) : (
              // isMesh3d: the solid is the stored mesh (push/pull in 3D), the
              // extrusion heights do not drive it.
              !selectedAnnotation?.isMesh3d &&
              selectedAnnotation?.shape3D?.key !== "REVOLUTION" && (
                <FieldAnnotationHeight
                  annotation={selectedAnnotation}
                  onChange={handleHeightChange}
                  disabled={isLocked("height")}
                  commitOnBlur
                />
              )
            )}
            <FieldAnnotationHeight
              annotation={selectedAnnotation}
              onChange={handleOffsetZChange}
              field="offsetZ"
              label="Offset"
              disabled={isLocked("offsetZ")}
              commitOnBlur
            />
            {isPolylineOrStrip && (
              <FieldAnnotationThickness
                annotation={selectedAnnotation}
                onChange={handleStrokeWidthChange}
                disabled={isLocked("strokeWidth")}
                commitOnBlur
              />
            )}
            <Box sx={{ flex: 1 }} />
            {(isPolylineOrStrip || selectedAnnotation?.type === "POLYGON") && (
              <FieldAnnotationIsExtSwitch
                checked={Boolean(selectedAnnotation?.isExt)}
                onChange={handleIsExtChange}
                disabled={isLocked("isExt")}
              />
            )}
            {selectedAnnotation?.type === "POLYLINE" &&
              selectedAnnotation?.shape3D?.key === "REVOLUTION" && (
                <FieldAnnotationRevolutionSolidSwitch
                  checked={selectedAnnotation?.shape3D?.solid === true}
                  onChange={handleRevolutionSolidChange}
                  disabled={isLocked("shape3D")}
                />
              )}
            <Shape3DSelector annotation={selectedAnnotation} />
          </Box>
        )}

        {/* Row 2a - DISC geometry: radius, partial revolution + sector bounds */}
        {!hasPart && selectedAnnotation?.type === "DISC" && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              px: 1.25,
              py: 0.25,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            <FieldsAnnotationDisc
              annotation={selectedAnnotation}
              compact
              commitOnBlur
            />
          </Box>
        )}

        {/* Row 2b - 3D custom offsets indicator + reset (only when present) */}
        {!hasPart && hasCustomOffsets && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              px: 1.25,
              py: 0.25,
              gap: 0.5,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            <Typography
              variant="caption"
              sx={{ color: "text.secondary", fontStyle: "italic" }}
            >
              3D custom
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Tooltip title="Réinitialiser les offsets 3D personnalisés">
              <IconButton
                size="small"
                onClick={handleResetCustomOffsets}
                sx={{
                  color: "text.disabled",
                  "&:hover": { bgcolor: "action.hover", color: "text.primary" },
                }}
              >
                <ResetIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          </Box>
        )}

        {/* Row 2c - swept along a line (sweepSources): sources + refresh.
            Not once frozen into a mesh (isMesh3d): the refresh would rebuild
            the parametric sweep under it. */}
        {!hasPart &&
          selectedAnnotation?.sweepSources &&
          !selectedAnnotation.isMesh3d && (
            <RowSweepSourcesRefresh annotation={selectedAnnotation} />
          )}

        {/* Row 2d: inline profiles of a POLYLINE (« Ajouter un profil ») —
            « Inverser » swaps each one to the other side of the guide. */}
        {!hasPart && selectedAnnotation?.type === "POLYLINE" && (
          <RowProfileLines
            annotation={selectedAnnotation}
            accentColor={accentColor}
          />
        )}

        {/* Row 2e: « Composant » — the templates it generates, to enable /
            disable for this annotation. */}
        {!hasPart && <RowComponentItems annotation={selectedAnnotation} />}

        {/* Row 3 - Measurements (right-aligned) — hidden in MIXED (group rows
            carry per-kind qties) and for a single segment (its row has the length) */}
        {!isMixedPart && !isSegmentPart && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              px: 1.25,
              py: 0.25,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            {/* Alert: the annotation is frozen into a 3D mesh (isMesh3d) */}
            {selectedAnnotation?.isMesh3d && (
              <Tooltip title="Maille 3D">
                <Chip
                  label="3D"
                  size="small"
                  color="secondary"
                  sx={{
                    mr: "auto",
                    height: 18,
                    fontSize: 11,
                    fontWeight: 600,
                    "& .MuiChip-label": { px: 0.75 },
                  }}
                />
              </Tooltip>
            )}
            <AnnotationMeasurements
              annotation={selectedAnnotation}
              part={part}
              angles={
                hasPart ? null : getAnnotationAnglesCount(selectedAnnotation)
              }
              ends={hasPart ? null : getAnnotationEndsCount(selectedAnnotation)}
            />
          </Box>
        )}

        {/* Row 3b - Procedure launch (only when template is linked to a CREATOR procedure) */}
        {!hasPart && <RowProcedureActionAuto annotation={selectedAnnotation} />}

        {/* Row 4 - Actions row */}
        {showActionsRow && (
          <ToolbarAnnotationActions
            accentColor={accentColor}
            hideClone
            hideResize
            onDelete={handleDeleteClick}
            hideDelete={hasPart}
            // Left of the strip: the annotation's base map (info when it is
            // the main one, "go to" button otherwise).
            extraActions={
              selectedAnnotation && !selectedAnnotation.isBaseMapAnnotation ? (
                <ButtonAnnotationBaseMap annotation={selectedAnnotation} />
              ) : null
            }
            layerChip={
              !hasPart &&
              selectedAnnotation &&
              !selectedAnnotation.isBaseMapAnnotation ? (
                <>
                  <ChipBlockLink annotations={[selectedAnnotation]} />
                  <ChipLayerSelector
                    annotationIds={[selectedAnnotation.id]}
                    annotations={[selectedAnnotation]}
                    baseMapId={selectedAnnotation.baseMapId}
                  />
                  <ChipAnnotationGroupSelector
                    annotations={[selectedAnnotation]}
                  />
                </>
              ) : null
            }
          />
        )}

        {/* Row 5 - Zones band (ZONES module): link the selection to zones */}
        {!hasPart && selectedAnnotation && (
          <SectionZonesBandInToolbar annotations={[selectedAnnotation]} />
        )}

        {/* Row 6 - Linked business objects (business-objects modules): one
            row per object the annotation feeds (unlink / exclude), then the
            active object to link it to */}
        {!hasPart && selectedAnnotation && (
          <SectionLinkedBusinessObjectsInToolbar
            annotations={[selectedAnnotation]}
          />
        )}

        {/* Bottom band: "auto" height + resize handle */}
        <Box sx={{ position: "sticky", bottom: 0, mt: "auto", zIndex: 1 }}>
          <PanelFooter
            onResizeMouseDown={handleResizeMouseDown}
            onResetSize={resetSize}
            onFitContent={fitContent}
            isAutoHeight={isAutoHeight}
          />
        </Box>

        {/* Template selector menu (same type) */}
        <Menu
          open={Boolean(templateAnchorEl)}
          anchorEl={templateAnchorEl}
          onClose={handleTemplateDropdownClose}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          transformOrigin={{ vertical: "top", horizontal: "left" }}
        >
          <SelectorAnnotationTemplateVariantDense
            selectedAnnotationTemplateId={
              selectedAnnotation?.annotationTemplateId
            }
            onChange={handleTemplateChange}
            annotationTemplates={sameTypeCandidates}
            listings={sameTypeListings}
          />
        </Menu>
      </Paper>

      <DialogApplyComponentTemplate
        open={Boolean(pendingComponentTemplate)}
        onClose={() => setPendingComponentTemplate(null)}
        onConfirm={handleComponentTemplateConfirm}
        componentTemplate={pendingComponentTemplate}
        annotation={selectedAnnotation}
      />
    </Box>
  );
}
