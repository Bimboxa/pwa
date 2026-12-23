import { useCallback, useEffect } from "react";
import { useSelector, useDispatch, useStore } from "react-redux";

import useMainBaseMap from "../hooks/useMainBaseMap";

import { setEnabledDrawingMode } from "../mapEditorSlice";
import { setNewAnnotation } from "Features/annotations/annotationsSlice";

import { selectBaseMapsGridMounted } from "Features/baseMapsGrid/baseMapsGridSlice";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

import { Architecture as Scale } from "@mui/icons-material";
import { Button, IconButton, Box, Paper, Tooltip } from "@mui/material";

import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import canFireCommandHotkey from "Features/commandsToolbar/utils/canFireCommandHotkey";

import theme from "Styles/theme";

const MEASURE_HOTKEY = "Q";

// Bottom-left « Prendre une cote » button of the 2D editor (MEASURE tool).
// Hotkey « Q », same letter as the 3D editor's « Cote » button
// (ButtonQuickCoteThreed), shown in the same corner badge. The key fires from
// the displayed 2D instance only (`isActiveViewer`: the MAP and BASE_MAPS
// instances may both be mounted), behind the shared guards of the command
// hotkeys (no modifier, no text input, no armed draw…), never under the PDF
// editor / base maps grid layers.
export default function ButtonEditScaleVariantFirst({ isActiveViewer }) {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const baseMap = useMainBaseMap();
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);

  const noScale = Boolean(baseMap) && !baseMap.meterByPx;

  // handlers

  const handleClick = useCallback(() => {
    dispatch(setEnabledDrawingMode("MEASURE"));
    dispatch(setNewAnnotation(
      {
        type: "MEASURE",
        strokeColor: theme.palette.secondary.main,
        strokeWidth: 2,
        strokeWidthUnit: "PX",
      }
    ));
  }, [dispatch]);

  useEffect(() => {
    if (!isActiveViewer || !baseMap) return undefined;

    const handleKeyDown = (e) => {
      if (e.key?.toLowerCase?.() !== MEASURE_HOTKEY.toLowerCase()) return;
      if (e.shiftKey) return;
      const state = store.getState();
      if (!canFireCommandHotkey(e, state)) return;
      if (selectPdfEditorOpen(state)) return;
      if (selectBaseMapsGridMounted(state)) return;
      e.preventDefault();
      handleClick();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActiveViewer, baseMap, store, handleClick]);

  if (enabledDrawingMode === "MEASURE") {
    return null;
  }

  if (noScale) {
    return (
      <Button
        variant="contained"
        color="secondary"
        startIcon={<Scale />}
        onClick={handleClick}
      >
        Mettre à l&apos;échelle
      </Button>
    );
  }

  return (
    <Paper
      sx={{
        borderRadius: "8px",
        transition: "all 0.2s ease",
        bgcolor: "background.paper",
        border: "none",
        display: "inline-flex",
        position: "relative",
        "&:hover": {
          elevation: 6,
          transform: "translateY(-2px)",
        },
      }}
    >
      <Box
        sx={{
          position: "absolute",
          bottom: -6,
          right: -2,
          transform: "scale(0.75)",
          transformOrigin: "bottom right",
          pointerEvents: "none",
          zIndex: 1,
          bgcolor: "background.paper",
          borderRadius: "6px",
          lineHeight: 0,
        }}
      >
        <ShortcutBadge>{MEASURE_HOTKEY}</ShortcutBadge>
      </Box>
      <Box sx={{ p: 0.5 }}>
        <Tooltip title="Prendre une cote">
          <IconButton onClick={handleClick} >
            <Scale />
          </IconButton>
        </Tooltip>
      </Box>
    </Paper>
  );
}
