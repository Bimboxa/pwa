import { useEffect, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import {
  selectCaptureFramingActive,
  selectEffectiveViewerKey,
} from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  Divider,
  IconButton,
  InputBase,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Close as CloseIcon,
  DeleteOutline as DeleteIcon,
  DragIndicator as GripIcon,
} from "@mui/icons-material";

import IconReferencePoint from "Features/icons/IconReferencePoint";
import FieldNumberCompact from "Features/threedMesh/components/FieldNumberCompact";

import useToolbarDrag from "Features/mapEditor/hooks/useToolbarDrag";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import { matchesActiveViewerKey } from "Features/viewers/utils/threedViewerKeys";

import IconButtonLocateScaleFigure from "Features/scaleFigure/components/IconButtonLocateScaleFigure";

import IconButtonFocusReferencePoint from "./IconButtonFocusReferencePoint";
import IconButtonReferencePointLock from "./IconButtonReferencePointLock";

import useReferencePoints from "../hooks/useReferencePoints";
import deleteReferencePointService from "../services/deleteReferencePointService";
import updateReferencePointService from "../services/updateReferencePointService";
import {
  REFERENCE_POINT_KIND_LABEL,
  REFERENCE_POINT_STYLE,
} from "../constants/referencePoints";
import { selectSelectedReferencePointId } from "../utils/referencePointSelection";
import {
  USER_AXES,
  getReferencePointUserCoords,
  getWorldPatchFromUserCoord,
} from "../utils/referencePointUserCoords";

const AXIS_LABELS = { x: "X", y: "Y", z: "Z" };

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable;
}

// Toolbar of the selected reference point, where the edit toolbar of a
// selected annotation stands (PopperEditAnnotation): its name (editable)
// and, below, its absolute coordinates X / Y / Z in metres — user frame, Z
// up — each editable (commit on Enter / blur: the point moves) unless its
// position is locked (lock toggle of the header). The focus button centres
// the view on the point (2D + 3D). « Localiser le
// personnage » brings the scale figure to the point. Delete key or the bin
// removes it (undoable). One instance per editor (`viewerKey`), only
// the one of the displayed editor renders.
export default function PopperReferencePoint({ viewerKey = null }) {
  const dispatch = useDispatch();

  // strings

  const deleteS = "Supprimer";
  const unitS = "m";

  // data

  const selectedId = useSelector(selectSelectedReferencePointId);
  const activeViewerKey = useSelector(selectEffectiveViewerKey);
  const captureFramingActive = useSelector(selectCaptureFramingActive);
  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);

  const shouldShow = viewerKey
    ? matchesActiveViewerKey(viewerKey, activeViewerKey)
    : activeViewerKey === "MAP";
  const enabled = Boolean(selectedId) && shouldShow;
  const points = useReferencePoints({ enabled });
  const point = enabled ? points.find((p) => p.id === selectedId) : null;

  // state

  const { dragOffset, isDragging, handleDragStart } = useToolbarDrag();
  const [name, setName] = useState("");

  useEffect(() => {
    setName(point?.name ?? "");
  }, [point?.id, point?.name]);

  // helpers

  const readOnly = Boolean(isReadOnlyScope || viewerMode);
  const open = Boolean(point) && !captureFramingActive;
  const pointId = point?.id;
  const coords = getReferencePointUserCoords(point);

  // Delete / Backspace removes the selected point (not while typing).
  useEffect(() => {
    if (!open || readOnly || !pointId) return undefined;
    function onKeyDown(e) {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      dispatch(setSelectedItem(null));
      deleteReferencePointService(pointId);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, readOnly, pointId, dispatch]);

  // handlers

  function commitName() {
    const next = name.trim();
    if (!next || next === point.name) {
      setName(point.name ?? "");
      return;
    }
    updateReferencePointService(point.id, { name: next });
  }

  function handleCoordCommit(axis, text) {
    const value = parseFloat(String(text).replace(",", "."));
    if (!Number.isFinite(value) || value === coords[axis]) return;
    const patch = getWorldPatchFromUserCoord(axis, value);
    if (patch) updateReferencePointService(point.id, patch);
  }

  function handleEnterBlur(e) {
    if (e.key === "Enter") e.target.blur?.();
  }

  function handleDelete() {
    dispatch(setSelectedItem(null));
    deleteReferencePointService(point.id);
  }

  function handleClose() {
    dispatch(setSelectedItem(null));
  }

  // render

  if (!open) return null;

  const stop = (e) => e.stopPropagation();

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
      <Paper
        elevation={6}
        sx={{
          pointerEvents: "auto",
          borderRadius: 3,
          overflow: "hidden",
          minWidth: 260,
        }}
      >
        <Box
          onMouseDown={handleDragStart}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1.25,
            py: 0.75,
            cursor: "grab",
            userSelect: "none",
            "&:active": { cursor: "grabbing" },
          }}
        >
          <GripIcon
            fontSize="small"
            sx={{ color: "text.disabled", flexShrink: 0 }}
          />
          <IconReferencePoint
            sx={{
              fontSize: 22,
              flexShrink: 0,
              color: REFERENCE_POINT_STYLE.color,
            }}
          />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="caption"
              sx={{
                display: "block",
                color: "text.secondary",
                fontSize: "0.7rem",
                lineHeight: 1.2,
              }}
            >
              {REFERENCE_POINT_KIND_LABEL}
            </Typography>
            <InputBase
              value={name}
              readOnly={readOnly}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                e.stopPropagation();
                handleEnterBlur(e);
              }}
              onMouseDown={stop}
              sx={{
                width: "100%",
                "& .MuiInputBase-input": {
                  p: 0,
                  fontWeight: 600,
                  fontSize: "0.8rem",
                },
              }}
            />
          </Box>
          <IconButtonFocusReferencePoint
            point={point}
            sx={{
              color: "text.secondary",
              "&:hover": { bgcolor: "action.hover", color: "text.primary" },
            }}
          />
          <IconButtonLocateScaleFigure
            point={point}
            sx={{
              color: "text.secondary",
              "&:hover": { bgcolor: "action.hover", color: "text.primary" },
            }}
          />
          <IconButtonReferencePointLock point={point} disabled={readOnly} />
          {!readOnly && (
            <Tooltip title={deleteS}>
              <IconButton
                size="small"
                onClick={handleDelete}
                onMouseDown={stop}
                sx={{
                  flexShrink: 0,
                  color: "text.secondary",
                  "&:hover": { bgcolor: "action.hover", color: "error.main" },
                }}
              >
                <DeleteIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
          <IconButton
            size="small"
            onClick={handleClose}
            onMouseDown={stop}
            sx={{
              flexShrink: 0,
              color: "text.disabled",
              "&:hover": { bgcolor: "action.hover", color: "text.primary" },
            }}
          >
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
        <Divider />
        <Box
          onKeyDown={handleEnterBlur}
          sx={{ display: "flex", alignItems: "center", px: 0.75, py: 0.25 }}
        >
          {USER_AXES.map((axis) => (
            <FieldNumberCompact
              key={axis}
              label={AXIS_LABELS[axis]}
              value={coords[axis]}
              unit={unitS}
              disabled={readOnly || Boolean(point.positionLocked)}
              onCommitText={(text) => handleCoordCommit(axis, text)}
            />
          ))}
        </Box>
      </Paper>
    </Box>
  );
}
