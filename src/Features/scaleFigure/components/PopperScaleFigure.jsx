import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import { selectCaptureFramingActive } from "Features/viewers/utils/effectiveViewerKey";

import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import {
  CenterFocusStrong as FocusIcon,
  Close as CloseIcon,
  DragIndicator as GripIcon,
} from "@mui/icons-material";

import useToolbarDrag from "Features/mapEditor/hooks/useToolbarDrag";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import useScaleFigure from "../hooks/useScaleFigure";
import { useScaleFigureName } from "../hooks/useScaleFigures";
import { selectIsScaleFigureSelected } from "../utils/scaleFigureSelection";

// Toolbar of the selected scale figure (« Personnage »), where the edit
// toolbar of a selected annotation stands (PopperEditAnnotation): only the
// name of the character — the figure has no property, the toolbar tells
// what the selection (and so the « Déplacer » tool) is about.
export default function PopperScaleFigure() {
  const dispatch = useDispatch();

  // strings

  const kindS = "Personnage";
  const focusS = "Zoomer sur le personnage";

  // data

  const { enabled, figure } = useScaleFigure();
  const figureName = useScaleFigureName();
  const isSelected = useSelector(selectIsScaleFigureSelected);
  const captureFramingActive = useSelector(selectCaptureFramingActive);

  // state

  const { dragOffset, isDragging, handleDragStart } = useToolbarDrag();

  // helpers

  const open = enabled && isSelected && !captureFramingActive;

  // handlers

  function handleFocus() {
    getActiveThreedEditor()?.fitToScaleFigure?.();
  }

  function handleClose() {
    dispatch(setSelectedItem(null));
  }

  // render

  if (!open) return null;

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
          minWidth: 230,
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
          <Box
            component="img"
            src={figure?.imageUrl}
            alt=""
            sx={{ width: 16, height: 32, objectFit: "contain", flexShrink: 0 }}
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
              {kindS}
            </Typography>
            <Typography
              variant="body2"
              noWrap
              sx={{ fontWeight: 600, fontSize: "0.8rem" }}
            >
              {figureName}
            </Typography>
          </Box>
          <Tooltip title={focusS}>
            <IconButton
              size="small"
              onClick={handleFocus}
              onMouseDown={(e) => e.stopPropagation()}
              sx={{
                flexShrink: 0,
                color: "text.secondary",
                "&:hover": { bgcolor: "action.hover", color: "text.primary" },
              }}
            >
              <FocusIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
          <IconButton
            size="small"
            onClick={handleClose}
            onMouseDown={(e) => e.stopPropagation()}
            sx={{
              flexShrink: 0,
              color: "text.disabled",
              "&:hover": { bgcolor: "action.hover", color: "text.primary" },
            }}
          >
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
      </Paper>
    </Box>
  );
}
