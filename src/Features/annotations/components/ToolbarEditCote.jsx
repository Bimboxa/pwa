import { useDispatch } from "react-redux";

import { clearSelection } from "Features/selection/selectionSlice";

import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import {
  DragIndicator as GripIcon,
  BugReport as BugReportIcon,
  Straighten as CoteIcon,
} from "@mui/icons-material";

import theme from "Styles/theme";

import ToolbarAnnotationActions from "./ToolbarAnnotationActions";

import stringifyAnnotationData from "../utils/stringifyAnnotationData";
import useSelectedAnnotation from "../hooks/useSelectedAnnotation";
import useDeleteAnnotation from "../hooks/useDeleteAnnotation";

// Compact edit toolbar of a selected COTE (dimension between two points),
// same structure as ToolbarEditBaseMapLink. A cote is a measurement: its
// placement is edited on the plan (drag of the value), its look in the
// properties panel — the toolbar only identifies the selection and gives the
// one action needed everywhere, phone included: delete.
export default function ToolbarEditCote({ onDragStart }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Cote";

  // data

  const selectedAnnotation = useSelectedAnnotation();
  const deleteAnnotation = useDeleteAnnotation();

  // helpers

  if (!selectedAnnotation) return null;

  const accentColor =
    selectedAnnotation.strokeColor || theme.palette.secondary.main;
  const label = selectedAnnotation.label?.trim();

  // handlers

  async function handleDelete() {
    await deleteAnnotation(selectedAnnotation.id);
    dispatch(clearSelection());
  }

  function handleCopyJson() {
    navigator.clipboard.writeText(stringifyAnnotationData(selectedAnnotation));
  }

  // render

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}
    >
      <Paper
        elevation={6}
        sx={{ borderRadius: 3, overflow: "hidden", minWidth: 200 }}
      >
        {/* Row 1 - identity (draggable) */}
        <Box
          onMouseDown={onDragStart}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            px: 1.25,
            py: 0.75,
            cursor: "grab",
            borderLeft: "4px solid",
            borderColor: accentColor,
          }}
        >
          <GripIcon sx={{ fontSize: 16, color: "text.disabled" }} />
          <CoteIcon sx={{ fontSize: 18, color: accentColor }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
            {label ? `${titleS} · ${label}` : titleS}
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Tooltip title="Copy annotation data" arrow>
            <IconButton
              size="small"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleCopyJson}
              sx={{
                color: "text.disabled",
                opacity: 0.4,
                "&:hover": { opacity: 1, bgcolor: "action.hover" },
              }}
            >
              <BugReportIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Row 2 - actions (delete) */}
        <Box sx={{ borderTop: "1px solid", borderColor: "divider" }}>
          <ToolbarAnnotationActions
            accentColor={accentColor}
            hideClone
            hideResize
            onDelete={handleDelete}
          />
        </Box>
      </Paper>
    </Box>
  );
}
