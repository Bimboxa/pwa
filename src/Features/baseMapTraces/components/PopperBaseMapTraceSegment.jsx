import { useEffect } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { selectSelectedItems } from "Features/selection/selectionSlice";
import {
  removeTraceBreakpoints,
  setSelectedTraceSegment,
} from "../baseMapTracesSlice";

import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";

import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import {
  DeleteOutline as DeleteIcon,
  DragIndicator as GripIcon,
} from "@mui/icons-material";

import IconOffsetZone from "Features/icons/IconOffsetZone";
import FieldOffsetZoneOffset from "Features/offsetZones/components/FieldOffsetZoneOffset";
import ToolbarEditOffsetZone from "Features/offsetZones/components/ToolbarEditOffsetZone";

import useDeleteAnnotation from "Features/annotations/hooks/useDeleteAnnotation";
import useToolbarDrag from "Features/mapEditor/hooks/useToolbarDrag";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import db from "App/db/db";

import createOffsetZoneBandService from "../services/createOffsetZoneBandService";
import { OFFSET_ZONE_COLOR } from "Features/offsetZones/utils/offsetZonePredicates";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable;
}

// Toolbar of the selected segment of a base map trace (LayerBaseMapTraces2d),
// where the edit toolbar of a selected annotation stands:
// - a shifted segment IS an offset zone of the traced base map: the toolbar
//   of the zone (name, shift, delete — Delete key too). Deleting the segment
//   deletes the zone: the band goes back to the plane of the base map;
// - a segment of the base line (between two breakpoints, shift 0): its
//   length and a shift field — a typed shift creates the offset band. The
//   bin removes its session breakpoints.
// One instance per editor (`viewerKey`), only the displayed one renders.
export default function PopperBaseMapTraceSegment({
  traces,
  viewerKey = null,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Segment du fond de plan";
  const lengthS = "Longueur";
  const removePointsS = "Retirer les points du segment";
  const zoneHelperS = "Glisser le segment : décalage le long de la normale";
  const baseHelperS = "Glisser le segment ou saisir un décalage : zone décalée";

  // data

  const selectedItems = useSelector(selectSelectedItems);
  const selected = useSelector((s) => s.baseMapTraces.selectedSegment);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const captureFramingActive = useSelector(selectCaptureFramingActive);
  const { isReadOnly } = useReadOnlyScope();
  const deleteAnnotation = useDeleteAnnotation();

  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";
  const isTraceSelected =
    selectedItems.length === 1 &&
    selectedItems[0].type === "BASE_MAP" &&
    selectedItems[0].id === selected?.baseMapId;
  const entry =
    shouldShow && isTraceSelected && !captureFramingActive && !isReadOnly
      ? traces?.find((t) => t.baseMap.id === selected.baseMapId)
      : null;
  const segment = entry?.segments.find((s) => s.key === selected.key) ?? null;
  const zoneId = segment?.zoneId ?? null;

  const zone = useLiveQuery(
    async () => (zoneId ? ((await db.annotations.get(zoneId)) ?? null) : null),
    [zoneId]
  );

  // state

  const { dragOffset, isDragging, handleDragStart } = useToolbarDrag();

  // helpers

  const isWhole =
    segment?.kind === "BASE" && segment.x0 <= 0 && segment.x1 >= 1;
  const liveZone = zoneId && zone && !zone.deletedAt ? zone : null;
  const open = Boolean(segment) && !isWhole && (!zoneId || Boolean(liveZone));

  // handlers

  async function handleDeleteZone() {
    if (!zoneId) return;
    dispatch(setSelectedTraceSegment(null));
    await deleteAnnotation(zoneId);
  }

  // Delete / Backspace removes the selected zone (not while typing).
  useEffect(() => {
    if (!open || !zoneId) return undefined;
    function onKeyDown(e) {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch(setSelectedTraceSegment(null));
      deleteAnnotation(zoneId);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, zoneId, dispatch]);

  async function handleBaseOffsetCommit(text) {
    const value = Number(String(text ?? "").replace(",", "."));
    if (!Number.isFinite(value) || value === 0) return;
    const baseMapId = entry.baseMap.id;
    const newZoneId = await createOffsetZoneBandService({
      baseMapId,
      projectId: entry.baseMap.projectId,
      x0: segment.x0,
      x1: segment.x1,
      zoneOffset: value,
      dispatch,
    });
    if (!newZoneId) return;
    dispatch(
      setSelectedTraceSegment({
        baseMapId,
        key: `ZONE::${newZoneId}`,
        kind: "BAND",
        zoneId: newZoneId,
        x0: segment.x0,
        x1: segment.x1,
      })
    );
  }

  function handleRemovePoints() {
    dispatch(
      removeTraceBreakpoints({
        baseMapId: entry.baseMap.id,
        xs: [segment.x0, segment.x1],
      })
    );
    dispatch(setSelectedTraceSegment(null));
  }

  // render

  if (!open) return null;

  const size = entry.baseMap.getImageSize?.();
  const meterByPx = entry.baseMap.getMeterByPx?.();
  const lengthM =
    size?.width && meterByPx
      ? (segment.x1 - segment.x0) * size.width * meterByPx
      : null;
  const rowSx = {
    px: 1.25,
    py: 0.75,
    borderTop: "1px solid",
    borderColor: "divider",
  };

  return (
    <Box
      sx={{
        position: "absolute",
        top: 16,
        left: "50%",
        transform: `translate(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px)`,
        zIndex: 1000,
        pointerEvents: "none",
        transition: isDragging.current ? "none" : "transform 0.1s ease-out",
      }}
    >
      <Box sx={{ pointerEvents: "auto" }}>
        {liveZone ? (
          <ToolbarEditOffsetZone
            zone={liveZone}
            onDelete={handleDeleteZone}
            helper={zoneHelperS}
            onDragStart={handleDragStart}
          />
        ) : (
          <Paper
            elevation={6}
            sx={{ borderRadius: 3, overflow: "hidden", minWidth: 260 }}
          >
            <Box
              onMouseDown={handleDragStart}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                px: 1.25,
                py: 0.75,
                cursor: "grab",
                borderLeft: "4px solid",
                borderColor: OFFSET_ZONE_COLOR,
              }}
            >
              <GripIcon sx={{ fontSize: 16, color: "text.disabled" }} />
              <IconOffsetZone sx={{ fontSize: 18, color: OFFSET_ZONE_COLOR }} />
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {titleS}
              </Typography>
              <Box sx={{ flexGrow: 1 }} />
              <Tooltip title={removePointsS} arrow>
                <IconButton
                  size="small"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={handleRemovePoints}
                >
                  <DeleteIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            </Box>
            {lengthM != null && (
              <Box
                sx={{ ...rowSx, display: "flex", alignItems: "center", gap: 1 }}
              >
                <Typography variant="caption" color="text.secondary">
                  {lengthS}
                </Typography>
                <Typography variant="body2">
                  {`${lengthM.toFixed(2)} m`}
                </Typography>
              </Box>
            )}
            <Box sx={rowSx}>
              <FieldOffsetZoneOffset
                value={0}
                onCommit={handleBaseOffsetCommit}
              />
            </Box>
            <Box sx={rowSx}>
              <Typography variant="caption" color="text.secondary">
                {baseHelperS}
              </Typography>
            </Box>
          </Paper>
        )}
      </Box>
    </Box>
  );
}
