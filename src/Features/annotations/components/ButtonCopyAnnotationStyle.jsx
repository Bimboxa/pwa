import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  setCopiedAnnotationStyle,
  setEnabledDrawingMode,
  toggleCopyAnnotationStyleField,
} from "Features/mapEditor/mapEditorSlice";

import {
  Box,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import {
  ArrowDropDown,
  Check as CheckIcon,
  FormatPaint as BrushIcon,
} from "@mui/icons-material";

import {
  COPY_ANNOTATION_STYLE_FIELDS,
  COPY_ANNOTATION_STYLE_MODE,
} from "Features/annotations/constants/copyAnnotationStyleMode";

// « Copier le style » split button of the ToolbarEditAnnotation header.
// Main part: captures the params of `annotation` (template, offset, height,
// thickness) and arms the COPY_ANNOTATION_STYLE mode — each click on another
// annotation then applies them (useApplyCopiedAnnotationStyle) until Escape;
// a second click disarms. Arrow: menu of the params a click applies
// (mapEditor.copyAnnotationStyleFields).
export default function ButtonCopyAnnotationStyle({ annotation }) {
  const dispatch = useDispatch();

  // strings

  const armS = "Copier le style vers d'autres annotations";
  const disarmS = "Arrêter la copie du style (Esc)";
  const noFieldS = "Aucun paramètre à copier";
  const fieldsS = "Paramètres à copier";

  // data

  const fields = useSelector((s) => s.mapEditor.copyAnnotationStyleFields);
  const armed = useSelector(
    (s) => s.mapEditor.enabledDrawingMode === COPY_ANNOTATION_STYLE_MODE
  );

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);

  // helpers

  const hasField = COPY_ANNOTATION_STYLE_FIELDS.some(({ key }) => fields[key]);
  const disabled = !armed && (!hasField || !annotation?.id);
  const tooltipS = armed ? disarmS : hasField ? armS : noFieldS;

  // handlers

  function handleClick() {
    if (armed) {
      dispatch(setEnabledDrawingMode(null));
      return;
    }
    dispatch(
      setCopiedAnnotationStyle({
        sourceAnnotationId: annotation.id,
        annotationTemplateId: annotation.annotationTemplateId ?? null,
        offsetZ: annotation.offsetZ ?? null,
        height: annotation.height ?? null,
        strokeWidth: annotation.strokeWidth ?? null,
        strokeWidthUnit: annotation.strokeWidthUnit ?? null,
      })
    );
    dispatch(setEnabledDrawingMode(COPY_ANNOTATION_STYLE_MODE));
  }

  function handleOpen(e) {
    setAnchorEl(e.currentTarget);
  }

  function handleClose() {
    setAnchorEl(null);
  }

  // render

  return (
    <Box sx={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
      <Tooltip title={tooltipS}>
        <span>
          <IconButton
            size="small"
            disabled={disabled}
            onClick={handleClick}
            onMouseDown={(e) => e.stopPropagation()}
            sx={{
              color: armed ? "secondary.main" : "text.disabled",
              "&:hover": {
                bgcolor: "action.hover",
                color: armed ? "secondary.main" : "text.primary",
              },
            }}
          >
            <BrushIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={fieldsS}>
        <IconButton
          size="small"
          onClick={handleOpen}
          onMouseDown={(e) => e.stopPropagation()}
          sx={{
            p: 0,
            width: 16,
            height: 30,
            borderRadius: "4px",
            color: open ? "secondary.main" : "text.disabled",
            "& .MuiSvgIcon-root": { fontSize: 16 },
          }}
        >
          <ArrowDropDown />
        </IconButton>
      </Tooltip>
      <Menu
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        onMouseDown={(e) => e.stopPropagation()}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {COPY_ANNOTATION_STYLE_FIELDS.map(({ key, label }) => (
          <MenuItem
            key={key}
            dense
            onClick={() => dispatch(toggleCopyAnnotationStyleField(key))}
          >
            <ListItemIcon>
              {fields[key] && <CheckIcon fontSize="small" />}
            </ListItemIcon>
            <ListItemText>
              <Box component="span" sx={{ fontSize: 14 }}>
                {label}
              </Box>
            </ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}
