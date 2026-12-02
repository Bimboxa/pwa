import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedListingId } from "Features/listings/listingsSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";

import { Box, Tooltip } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ArrowDropDown from "@mui/icons-material/ArrowDropDown";

import ToolPickerMenu from "Features/mapEditor/components/ToolPickerMenu";
import useDrawFromTemplate from "Features/mapEditor/hooks/useDrawFromTemplate";

import { isMeshBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import { selectDrawingToolsEditor } from "Features/meshPaint/utils/meshBrushSelectors";
import { DRAWING_TOOLS_EDITOR_3D } from "Features/mapEditor/utils/filterDrawingToolsForEditor";

// ---------------------------------------------------------------------------
// SplitButtonStartDraw — split button of a template row, tinted with the
// template color (same scheme as the popper's tool button: alpha background +
// colored icon, solid color + white icon on hover): the left segment shows
// the active tool and starts drawing, the right arrow opens the tool picker
// (other tools of the template's drawing shape + "Éditer le gabarit").
// ---------------------------------------------------------------------------

const segmentSx = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  bgcolor: "transparent",
  cursor: "pointer",
  p: 0,
  "&:disabled": { cursor: "default", color: "grey.500" },
};

export default function SplitButtonStartDraw({
  annotationTemplate,
  listingId,
}) {
  const dispatch = useDispatch();

  // data

  const {
    tools,
    activeTool,
    hasFixedTool,
    canDrawInCurrentEditor,
    startDraw,
    selectToolAndDraw,
  } = useDrawFromTemplate(annotationTemplate, listingId);

  // state

  const [toolMenuAnchor, setToolMenuAnchor] = useState(null);

  // helpers

  const ActiveToolIcon = activeTool?.Icon;
  const disabled = !canDrawInCurrentEditor;
  // « Pinceau »: the row paints parts (3D) or converts annotations (2D)
  // instead of drawing.
  const toolsEditor = useSelector(selectDrawingToolsEditor);
  const actionLabel = isMeshBrushDrawingMode(activeTool?.key)
    ? toolsEditor === DRAWING_TOOLS_EDITOR_3D
      ? "Peindre"
      : "Convertir"
    : "Dessiner";
  const templateColor =
    annotationTemplate?.fillColor ?? annotationTemplate?.strokeColor ?? "#999";
  const menuOpen = Boolean(toolMenuAnchor);

  // handlers

  const handleDrawClick = (e) => {
    e.stopPropagation();
    startDraw();
  };

  const handleArrowClick = (e) => {
    e.stopPropagation();
    setToolMenuAnchor(e.currentTarget);
  };

  const handleEditTemplate = () => {
    dispatch(setSelectedListingId(listingId));
    dispatch(
      setSelectedItem({
        id: annotationTemplate?.id,
        type: "ANNOTATION_TEMPLATE",
      })
    );
    dispatch(setSelectedMenuItemKey("SELECTION_PROPERTIES"));
  };

  // render

  if (!ActiveToolIcon) return null;

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "stretch",
          height: 32,
          borderRadius: 2,
          overflow: "hidden",
          bgcolor: disabled
            ? "action.disabledBackground"
            : alpha(templateColor, 0.15),
          flexShrink: 0,
        }}
      >
        <Tooltip
          title={
            disabled
              ? "Indisponible dans l'éditeur 3D"
              : `${actionLabel} — ${activeTool?.label ?? ""}`
          }
          arrow
        >
          {/* span keeps the tooltip working on the disabled button */}
          <Box component="span" sx={{ display: "flex" }}>
            <Box
              component="button"
              onClick={handleDrawClick}
              disabled={disabled}
              sx={{
                ...segmentSx,
                width: 36,
                color: templateColor,
                "&:hover": disabled
                  ? {}
                  : { bgcolor: templateColor, color: "common.white" },
              }}
            >
              <ActiveToolIcon sx={{ fontSize: 18 }} />
            </Box>
          </Box>
        </Tooltip>
        {/* REVOLUTION_AXIS: single fixed tool — no picker segment. */}
        {!hasFixedTool && (
          <Tooltip title="Changer d'outil" arrow>
            <Box
              component="button"
              onClick={handleArrowClick}
              sx={{
                ...segmentSx,
                width: 20,
                borderLeft: "1px solid",
                borderColor: alpha(templateColor, 0.4),
                bgcolor: menuOpen ? templateColor : "transparent",
                color: menuOpen ? "common.white" : templateColor,
                "&:hover": { bgcolor: templateColor, color: "common.white" },
              }}
            >
              <ArrowDropDown sx={{ fontSize: 16 }} />
            </Box>
          </Tooltip>
        )}
      </Box>

      <ToolPickerMenu
        anchorEl={toolMenuAnchor}
        open={menuOpen}
        onClose={() => setToolMenuAnchor(null)}
        annotationTemplate={annotationTemplate}
        tools={tools}
        onSelectTool={selectToolAndDraw}
        onEdit={handleEditTemplate}
      />
    </>
  );
}
