import { useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  selectSelectedItems,
  removeSelectedItem,
  setSelectedItems,
} from "Features/selection/selectionSlice";

import useDeleteAnnotations from "../hooks/useDeleteAnnotations";
import useUpdateAnnotations from "../hooks/useUpdateAnnotations";
import useAnnotationTemplateCandidates from "../hooks/useAnnotationTemplateCandidates";
import useChangeAnnotationsTemplate, {
  getTemplateChangeTargets,
  useAnnotationTemplatesById,
} from "../hooks/useChangeAnnotationsTemplate";
import useSubtractedSurfacesM2 from "../hooks/useSubtractedSurfacesM2";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";

import stringifyAnnotationData from "../utils/stringifyAnnotationData";
import getAnnotationQties from "../utils/getAnnotationQties";
import getQtiesSurface from "../utils/getQtiesSurface";
import annotationHasSurfaceQty from "../utils/annotationHasSurfaceQty";
import getAnnotationAnglesCount, {
  getAnnotationEndsCount,
} from "../utils/getAnnotationAnglesCount";
import getMergePreviewCounts from "../utils/getMergePreviewCounts";
import DRAWING_SHAPE_CONFIG from "../constants/drawingShapeConfig";

import {
  Box,
  Button,
  Divider,
  IconButton,
  Menu,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  DragIndicator as GripIcon,
  Close as RemoveIcon,
  TableChart as TableChartIcon,
  BugReport as BugReportIcon,
  ArrowDropDown as ArrowDropDownIcon,
  WidgetsOutlined as BlockIcon,
} from "@mui/icons-material";
import AnnotationTemplateIcon from "./AnnotationTemplateIcon";
import AnnotationMeasurements from "./AnnotationMeasurements";
import FieldAnnotationHeight from "./FieldAnnotationHeight";
import FieldAnnotationIsExtSwitch from "./FieldAnnotationIsExtSwitch";
import Shape3DBatchSelector from "./Shape3DBatchSelector";
import ToolbarAnnotationActions from "./ToolbarAnnotationActions";
import SelectorAnnotationTemplateVariantDense from "./SelectorAnnotationTemplateVariantDense";
import ChipLayerSelector from "Features/layers/components/ChipLayerSelector";
import ChipAnnotationGroupSelector from "Features/annotationGroups/components/ChipAnnotationGroupSelector";
import ChipBlockLink from "Features/blocks/components/ChipBlockLink";
import ButtonsAlignAnnotations from "Features/annotationAlign/components/ButtonsAlignAnnotations";
import useBlocks from "Features/blocks/hooks/useBlocks";
import {
  BLOCK_LABEL,
  isBlockInstanceAnnotation,
} from "Features/blocks/utils/blockTypes";
import SectionZonesBandInToolbar from "Features/zonings/components/SectionZonesBandInToolbar";
import SectionLinkedBusinessObjectsInToolbar from "Features/businessObjects/components/SectionLinkedBusinessObjectsInToolbar";
import DialogGeneric from "Features/layout/components/DialogGeneric";
import usePanelResize from "Features/layout/hooks/usePanelResize";
import PanelFooter from "Features/layout/components/PanelFooter";
import DatagridAnnotations from "./DatagridAnnotations";
import DialogApplyComponentTemplate from "Features/annotationComponents/components/DialogApplyComponentTemplate";
import isComponentTemplate from "Features/annotationComponents/utils/isComponentTemplate";
import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";

// Row label of the template-less annotations, grouped by annotation type.
// STRIP has no drawing shape of its own (drawn with the « Ligne » shape).
const TYPE_LABEL_OVERRIDES = { STRIP: "Bande" };

function getAnnotationTypeLabel(type) {
  return (
    TYPE_LABEL_OVERRIDES[type] ?? DRAWING_SHAPE_CONFIG[type]?.label ?? type
  );
}

// Properties toolbar of SEVERAL selected annotations (template groups,
// batch height / offset / isExt / 3D shape, layer, delete). The annotation
// COMMANDS (Dupliquer, Fusionner, Découper…) live in the unified commands
// toolbar (Features/commandsToolbar) — the align / centre ones are also
// offered here (`enableAlign`: 2D editor only).
export default function ToolbarEditAnnotations({
  allAnnotations,
  onDragStart,
  enableAlign = false,
}) {
  const dispatch = useDispatch();

  // data

  const selectedItems = useSelector(selectSelectedItems);
  const deleteAnnotations = useDeleteAnnotations();
  const baseMap = useMainBaseMap();
  const { value: baseMaps } = useBaseMaps();
  const blocks = useBlocks();

  // helpers - block labels (rows of the selected block instances)

  const blockLabelById = useMemo(() => {
    const map = {};
    (blocks || []).forEach((b) => {
      map[b.id] = b.label;
    });
    return map;
  }, [blocks]);

  // helpers - selected annotations

  const annotations = useMemo(
    () =>
      allAnnotations.filter((a) =>
        selectedItems.some((item) => item.nodeId === a.id)
      ),
    [allAnnotations, selectedItems]
  );

  // Template candidates of the WHOLE selection (union over the selected
  // rows): a mixed RULER + COTE selection sees both families; the chosen
  // template is then applied to the compatible rows only.
  const { candidates: sameTypeCandidates, listings: sameTypeListings } =
    useAnnotationTemplateCandidates(annotations, { variant: "sameType" }) ?? {};
  const updateAnnotations = useUpdateAnnotations();
  const changeAnnotationsTemplate = useChangeAnnotationsTemplate();
  const templatesById = useAnnotationTemplatesById();

  // state

  const [openDatagrid, setOpenDatagrid] = useState(false);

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
  const [templateAnchorEl, setTemplateAnchorEl] = useState(null);
  // component template picked in the menu, awaiting its items dialog
  const [pendingComponentTemplate, setPendingComponentTemplate] =
    useState(null);
  const [pendingHeight, setPendingHeight] = useState(null);
  const [pendingOffsetZ, setPendingOffsetZ] = useState(null);
  const [pendingIsExt, setPendingIsExt] = useState(null);

  const count = annotations.length;
  const countLabel = `${count} annotation${count > 1 ? "s" : ""} sélectionnée${count > 1 ? "s" : ""}`;

  // helpers - batch height

  // Distinct heights among the current selection (undefined treated as a value)
  const heightValues = [...new Set(annotations.map((a) => a.height))];
  const heightsAreUniform = heightValues.length === 1;
  const allPolygons =
    count > 0 && annotations.every((a) => a.type === "POLYGON");
  const heightDisplayValue = heightsAreUniform
    ? (heightValues[0] ?? "")
    : allPolygons
      ? "Epaisseurs variables"
      : "Hauteurs variables";

  // Stable signature so the field remounts (resets its internal localValue)
  // when the selection changes.
  const selectionKey = annotations
    .map((a) => a.id)
    .sort()
    .join(",");

  // Only a finite number is a committable height.
  const canApplyHeight =
    typeof pendingHeight === "number" && Number.isFinite(pendingHeight);

  // helpers - batch offsetZ (elevation of the annotation base, metres)

  const offsetZValues = [...new Set(annotations.map((a) => a.offsetZ))];
  const offsetZAreUniform = offsetZValues.length === 1;
  const offsetZDisplayValue = offsetZAreUniform
    ? (offsetZValues[0] ?? "")
    : "Offsets variables";
  const canApplyOffsetZ =
    typeof pendingOffsetZ === "number" && Number.isFinite(pendingOffsetZ);

  // Batch isExt (exterior-side flag) only targets polylines / strips;
  // the switch shows ON when ALL targets are flagged. Toggling only stages
  // the value (pendingIsExt); "Appliquer" persists it.
  const isExtTargets = annotations.filter(
    (a) => a.type === "POLYLINE" || a.type === "STRIP" || a.type === "POLYGON"
  );
  const allTargetsAreExt =
    isExtTargets.length > 0 && isExtTargets.every((a) => a.isExt);
  const canApplyIsExt =
    typeof pendingIsExt === "boolean" && pendingIsExt !== allTargetsAreExt;
  const canApplyBatch = canApplyHeight || canApplyIsExt || canApplyOffsetZ;

  // helpers - group by annotationTemplateId with aggregated quantities

  // Quantities use each annotation's own base map scale (a 3D selection can
  // mix base maps with different meterByPx); fallback: the main base map.
  const meterByPxByBaseMapId = useMemo(() => {
    const map = {};
    (baseMaps || []).forEach((bm) => {
      map[bm.id] = bm.meterByPx;
    });
    return map;
  }, [baseMaps]);

  // Developed surface removed by the 3D subtractions (POLYLINE sheet hosts),
  // per annotation — deducted like the single toolbar does.
  const removedM2ById = useSubtractedSurfacesM2(annotations);

  // The totals MUST equal the sum of the quantities each annotation shows
  // when selected alone (AnnotationMeasurements): same qties inputs, same
  // developed values, same deductions.
  const templateGroups = useMemo(() => {
    const groups = new Map();

    for (const annotation of annotations) {
      // Block instances have no template: one row per block. Template-less
      // annotations: one row per annotation type (POLYLINE, STRIP, POLYGON…).
      const isBlockInstance = isBlockInstanceAnnotation(annotation);
      const isTemplateless =
        !isBlockInstance && !annotation.annotationTemplateId;
      const key = isBlockInstance
        ? `BLOCK:${annotation.instanceOfBlockId}`
        : isTemplateless
          ? `TYPE:${annotation.type}`
          : annotation.annotationTemplateId;
      const existing = groups.get(key);

      const meterByPx =
        meterByPxByBaseMapId[annotation.baseMapId] ?? baseMap?.meterByPx;
      const qties = getAnnotationQties({
        annotation,
        meterByPx,
        imageSize: baseMap?.getImageSize?.(),
      });

      // Intrinsic unit count (LINEAR_LAYOUT: number of bars) — other types
      // don't carry one, their ×N suffix already shows the annotation count.
      const unitCount =
        qties?.enabled && Number.isFinite(qties.count) ? qties.count : 0;

      // Corner count — null for types other than POLYLINE / STRIP.
      const anglesCount = getAnnotationAnglesCount(annotation);
      // End count — summed per annotation, touching ends are not paired.
      const endsCount = getAnnotationEndsCount(annotation);

      // Surface — only the annotations that carry one (surface types, mesh
      // 3D, POLYLINE with a height…), same rule as the single toolbar.
      const hasSurface = annotationHasSurfaceQty(annotation);
      const surface =
        hasSurface && qties?.enabled
          ? Math.max(
              0,
              (getQtiesSurface(qties) || 0) -
                (removedM2ById[annotation.id] || 0)
            )
          : 0;
      // Developed length preferred (sloped / stairs), like the surface.
      const length = qties?.enabled
        ? (qties.lengthDeveloped ?? qties.length) || 0
        : 0;

      if (existing) {
        existing.annotationIds.push(annotation.id);
        existing.annotations.push(annotation);
        existing.count += 1;
        if (hasSurface) existing.hasSurface = true;
        existing.totalSurface += surface;
        if (qties?.enabled) {
          existing.totalLength += length;
          existing.totalLayoutLength += qties.layoutLength || 0;
          existing.totalUnits += unitCount;
        }
        if (anglesCount != null) {
          existing.hasAngles = true;
          existing.totalAngles += anglesCount;
        }
        if (endsCount != null) {
          existing.hasEnds = true;
          existing.totalEnds += endsCount;
        }
      } else {
        groups.set(key, {
          templateId: key,
          annotation,
          blockId: isBlockInstance ? annotation.instanceOfBlockId : null,
          typeLabel: isTemplateless
            ? getAnnotationTypeLabel(annotation.type)
            : null,
          annotationIds: [annotation.id],
          annotations: [annotation],
          count: 1,
          totalSurface: surface,
          totalLength: length,
          totalLayoutLength: qties?.enabled ? qties.layoutLength || 0 : 0,
          totalUnits: unitCount,
          hasAngles: anglesCount != null,
          totalAngles: anglesCount ?? 0,
          hasEnds: endsCount != null,
          totalEnds: endsCount ?? 0,
          hasSurface,
        });
      }
    }

    // Counts once merged — only when touching lines can be merged.
    return Array.from(groups.values()).map((group) => ({
      ...group,
      mergePreview: getMergePreviewCounts(group.annotations),
    }));
  }, [annotations, meterByPxByBaseMapId, baseMap, removedM2ById]);

  // handlers

  // Reset the pending values whenever the selection changes
  useEffect(() => {
    setPendingHeight(null);
    setPendingOffsetZ(null);
    setPendingIsExt(null);
  }, [selectionKey]);

  // Field onChange only stores the pending value; it does NOT persist.
  function handleBatchHeightFieldChange(updated) {
    setPendingHeight(updated?.height);
  }

  function handleBatchOffsetZFieldChange(updated) {
    setPendingOffsetZ(updated?.offsetZ);
  }

  async function handleApplyBatch() {
    if (!canApplyBatch || annotations.length === 0) return;
    // Merge height + offsetZ (all annotations) and isExt (polylines /
    // strips only) into a single update per annotation.
    const updatesById = new Map();
    if (canApplyHeight) {
      for (const a of annotations) {
        updatesById.set(a.id, { id: a.id, height: pendingHeight });
      }
    }
    if (canApplyOffsetZ) {
      for (const a of annotations) {
        const update = updatesById.get(a.id) ?? { id: a.id };
        update.offsetZ = pendingOffsetZ;
        updatesById.set(a.id, update);
      }
    }
    if (canApplyIsExt) {
      for (const a of isExtTargets) {
        const update = updatesById.get(a.id) ?? { id: a.id };
        update.isExt = pendingIsExt;
        updatesById.set(a.id, update);
      }
    }
    await updateAnnotations([...updatesById.values()]);
    setPendingHeight(null);
    setPendingOffsetZ(null);
    setPendingIsExt(null);
  }

  function handleRemoveTemplateFromSelection(annotationIds) {
    for (const annotationId of annotationIds) {
      const item = selectedItems.find((i) => i.nodeId === annotationId);
      if (item) {
        dispatch(removeSelectedItem(item.id));
      }
    }
  }

  function handleTemplateDropdownClick(event) {
    event.stopPropagation();
    setTemplateAnchorEl(event.currentTarget);
  }

  function handleTemplateDropdownClose() {
    setTemplateAnchorEl(null);
  }

  // helpers - template change targets

  // Selected rows a candidate template may be assigned to (same shape).
  function getTemplateTargets(template) {
    return getTemplateChangeTargets(annotations, template, { templatesById });
  }

  // The selection's common template, when it has exactly one.
  const templateIds = [
    ...new Set(annotations.map((a) => a.annotationTemplateId)),
  ];
  const commonTemplateId = templateIds.length === 1 ? templateIds[0] : null;

  // Mixed selection: not every candidate applies to every selected row, so
  // each row of the menu shows how many annotations it would affect.
  const isMixedSelection =
    count > 1 &&
    (sameTypeCandidates ?? []).some(
      (t) => getTemplateTargets(t).length !== count
    );

  async function handleTemplateChange(annotationTemplateId) {
    const template = sameTypeCandidates?.find(
      (t) => t.id === annotationTemplateId
    );
    if (!template) return;

    // A component: its items are picked in a dialog before anything is
    // written (see DialogApplyComponentTemplate).
    if (isComponentTemplate(template) && template.id !== commonTemplateId) {
      handleTemplateDropdownClose();
      setPendingComponentTemplate(template);
      return;
    }

    // Batch diff-only patch of the compatible rows (same path as the
    // single-selection toolbar and the « Changer de style » command).
    await changeAnnotationsTemplate(annotations, template, { baseMap });
    handleTemplateDropdownClose();
  }

  async function handleComponentTemplateConfirm(componentItemsEnabled) {
    await changeAnnotationsTemplate(annotations, pendingComponentTemplate, {
      baseMap,
      componentItemsEnabled,
    });
    setPendingComponentTemplate(null);
  }

  const pendingComponentTargets = pendingComponentTemplate
    ? getTemplateTargets(pendingComponentTemplate)
    : [];

  // The selected items this toolbar does not list (mailles, cut lines of a
  // mixed selection — their own sections, below): they survive its actions.
  function getOtherItems() {
    const ids = new Set(annotations.map((a) => a.id));
    return selectedItems.filter((item) => !ids.has(item.nodeId));
  }

  // Empties the annotations side of the selection.
  function handleClearAnnotationsSelection() {
    dispatch(setSelectedItems(getOtherItems()));
  }

  async function handleDeleteClick() {
    const otherItems = getOtherItems();
    await deleteAnnotations(annotations.map((a) => a.id));
    dispatch(setSelectedItems(otherItems));
  }

  // Nothing of this toolbar's kind in the selection (e.g. cut lines + mailles
  // only): the other sections of the popper stand alone.
  if (count === 0) return null;

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        minHeight: 0,
        maxHeight: "100%",
      }}
    >
      <Paper
        ref={paperRef}
        elevation={6}
        sx={{
          borderRadius: 3,
          overflow: "hidden",
          minWidth: 250,
          // Explicit size once resized (the template list takes the slack).
          ...(size && { width: size.width, height: size.height }),
          // The header and the bottom tools stay pinned: only the template
          // group list scrolls, so a large selection never pushes the actions
          // row off screen.
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          maxHeight: "100%",
        }}
      >
        {/* Header - draggable */}
        <Box
          onMouseDown={onDragStart}
          sx={{
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            px: 1.5,
            py: 1,
            borderBottom: "1px solid",
            borderColor: "divider",
            cursor: "grab",
            userSelect: "none",
            "&:active": { cursor: "grabbing" },
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <GripIcon
              fontSize="small"
              sx={{ color: "text.disabled", flexShrink: 0 }}
            />
            <Typography
              variant="body2"
              sx={{ fontWeight: 600, fontSize: "0.8rem" }}
            >
              {countLabel}
            </Typography>
          </Box>
          {/* Right group: debug copy, data grid, clear (kept side by side) */}
          <Box sx={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
            <Tooltip title="Copy annotations data">
              <IconButton
                size="small"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (annotations?.length > 0) {
                    // imageSize + meterByPx make the export self-contained for
                    // the AI meshing prompt (docs/annotations/MESH_IMPORT_PROMPT.md)
                    const data = stringifyAnnotationData({
                      imageSize: baseMap?.getImageSize?.() ?? null,
                      meterByPx:
                        baseMap?.getMeterByPx?.() ?? baseMap?.meterByPx ?? null,
                      annotations,
                    });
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
            <Tooltip title="Voir les données">
              <IconButton
                size="small"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => setOpenDatagrid(true)}
                sx={{ flexShrink: 0 }}
              >
                <TableChartIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Vider la sélection d'annotations">
              <IconButton
                size="small"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={handleClearAnnotationsSelection}
                sx={{ flexShrink: 0 }}
              >
                <RemoveIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Template group rows - the only scrollable area of the toolbar */}
        <Box
          sx={{
            pt: 0.5,
            flex: "1 1 auto",
            minHeight: 0,
            overflowY: "auto",
            overflowX: "hidden",
          }}
        >
          {templateGroups.map((group) => (
            <TemplateGroupRow
              key={group.templateId}
              group={group}
              blockLabel={
                group.blockId
                  ? (blockLabelById[group.blockId] ?? BLOCK_LABEL)
                  : null
              }
              onRemove={() =>
                handleRemoveTemplateFromSelection(group.annotationIds)
              }
            />
          ))}
        </Box>

        <Box
          sx={{
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: 1.25,
            py: 0.5,
          }}
        >
          <Tooltip title="Changer le gabarit">
            <IconButton
              size="small"
              onClick={handleTemplateDropdownClick}
              sx={{
                borderRadius: 1,
                fontSize: "0.75rem",
                color: "text.secondary",
                "&:hover": { bgcolor: "action.hover", color: "text.primary" },
              }}
            >
              <ArrowDropDownIcon sx={{ fontSize: 18, mr: 0.25 }} />
              <Typography variant="caption" sx={{ fontWeight: 500 }}>
                Changer le gabarit
              </Typography>
            </IconButton>
          </Tooltip>
        </Box>

        <Divider sx={{ flexShrink: 0 }} />

        {/* Batch height + offsetZ */}
        <Box
          sx={{
            flexShrink: 0,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            px: 1.25,
            py: 0.75,
          }}
        >
          <FieldAnnotationHeight
            key={selectionKey}
            annotation={{
              id: "batch-height",
              height: heightDisplayValue,
              ...(allPolygons && { type: "POLYGON" }),
            }}
            onChange={handleBatchHeightFieldChange}
          />
          <FieldAnnotationHeight
            key={`${selectionKey}-offsetZ`}
            annotation={{ id: "batch-offsetZ", offsetZ: offsetZDisplayValue }}
            onChange={handleBatchOffsetZFieldChange}
            field="offsetZ"
            label="Offset"
          />
          {isExtTargets.length > 0 && (
            <FieldAnnotationIsExtSwitch
              checked={pendingIsExt ?? allTargetsAreExt}
              onChange={setPendingIsExt}
            />
          )}
          <Button
            size="small"
            variant="outlined"
            disabled={!canApplyBatch}
            onClick={handleApplyBatch}
            sx={{ flexShrink: 0 }}
          >
            Appliquer
          </Button>
        </Box>

        {/* Batch 3D shape (e.g. revolution from a shared axis) */}
        <Box sx={{ flexShrink: 0 }}>
          <Shape3DBatchSelector annotations={annotations} />
        </Box>

        <Divider sx={{ flexShrink: 0 }} />

        {/* Actions row */}
        <Box sx={{ flexShrink: 0 }}>
          <ToolbarAnnotationActions
            accentColor="#6366F1"
            hideClone
            hideResize
            onDelete={handleDeleteClick}
            extraActions={
              enableAlign ? (
                <ButtonsAlignAnnotations
                  annotations={annotations}
                  allAnnotations={allAnnotations}
                />
              ) : null
            }
            layerChip={
              annotations.length > 0 ? (
                <>
                  <ChipBlockLink annotations={annotations} />
                  <ChipLayerSelector
                    annotationIds={annotations.map((a) => a.id)}
                    annotations={annotations}
                    baseMapId={baseMap?.id}
                  />
                  <ChipAnnotationGroupSelector annotations={annotations} />
                </>
              ) : null
            }
          />

          {/* Zones band (ZONES module): link the selection to zones */}
          <SectionZonesBandInToolbar annotations={annotations} />

          {/* Linked business objects (business-objects modules): one row per
              object the selection feeds (unlink / exclude), then the active
              object to link it to */}
          <SectionLinkedBusinessObjectsInToolbar annotations={annotations} />
        </Box>

        {/* Bottom band: "auto" height + resize handle */}
        <PanelFooter
          onResizeMouseDown={handleResizeMouseDown}
          onResetSize={resetSize}
          onFitContent={fitContent}
          isAutoHeight={isAutoHeight}
        />

        {/* Template change menu (same type) */}
        <Menu
          open={Boolean(templateAnchorEl)}
          anchorEl={templateAnchorEl}
          onClose={handleTemplateDropdownClose}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          transformOrigin={{ vertical: "top", horizontal: "left" }}
        >
          <SelectorAnnotationTemplateVariantDense
            selectedAnnotationTemplateId={commonTemplateId}
            onChange={handleTemplateChange}
            annotationTemplates={sameTypeCandidates}
            listings={sameTypeListings}
            getItemSuffix={
              isMixedSelection
                ? (t) => `· ${getTemplateTargets(t).length}`
                : null
            }
          />
        </Menu>
      </Paper>

      <DialogApplyComponentTemplate
        open={Boolean(pendingComponentTemplate)}
        onClose={() => setPendingComponentTemplate(null)}
        onConfirm={handleComponentTemplateConfirm}
        componentTemplate={pendingComponentTemplate}
        annotation={pendingComponentTargets[0]}
        count={pendingComponentTargets.length}
      />

      <DialogGeneric
        title={countLabel}
        open={openDatagrid}
        onClose={() => setOpenDatagrid(false)}
        vw="90"
        vh="80"
      >
        <BoxFlexVStretch>
          <DatagridAnnotations
            annotations={annotations}
            onClose={() => setOpenDatagrid(false)}
          />
        </BoxFlexVStretch>
      </DialogGeneric>
    </Box>
  );
}

// --- Template group row within multi-selection toolbar ---

function TemplateGroupRow({ group, blockLabel, onRemove }) {
  // helpers

  const {
    annotation,
    count,
    totalSurface,
    totalLength,
    totalLayoutLength,
    totalUnits,
    hasAngles,
    totalAngles,
    hasEnds,
    totalEnds,
    mergePreview,
    hasSurface,
  } = group;
  // Block instances: the label of their block.
  const isBlock = Boolean(group.blockId);
  // Template-less annotations: the label of their type.
  const label = isBlock
    ? blockLabel
    : group.typeLabel ||
      annotation?.annotationTemplateProps?.label ||
      annotation?.label ||
      "-";
  const countSuffix = count > 1 ? ` (×${count})` : "";

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 1.25,
        py: 0.75,
        "&:hover": { bgcolor: "action.hover" },
        transition: "background 0.1s",
      }}
    >
      {isBlock ? (
        <BlockIcon sx={{ fontSize: 16, color: "primary.main" }} />
      ) : (
        <AnnotationTemplateIcon template={annotation || {}} size={16} />
      )}

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{
            fontWeight: 600,
            fontSize: "0.8rem",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {label}
          {countSuffix && (
            <Typography
              component="span"
              variant="body2"
              sx={{
                fontSize: "0.8rem",
                fontWeight: 400,
                color: "text.secondary",
              }}
            >
              {countSuffix}
            </Typography>
          )}
        </Typography>
        <AnnotationMeasurements
          surface={hasSurface && totalSurface > 0 ? totalSurface : null}
          length={totalLength > 0 ? totalLength : null}
          layoutLength={totalLayoutLength > 0 ? totalLayoutLength : null}
          units={totalUnits > 0 ? totalUnits : null}
          angles={hasAngles ? totalAngles : null}
          ends={hasEnds ? totalEnds : null}
          mergePreview={mergePreview}
        />
      </Box>

      <Tooltip title="Retirer de la sélection">
        <IconButton
          size="small"
          onClick={onRemove}
          sx={{
            flexShrink: 0,
            color: "text.disabled",
            "&:hover": { color: "error.main", bgcolor: "error.lighter" },
          }}
        >
          <RemoveIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
