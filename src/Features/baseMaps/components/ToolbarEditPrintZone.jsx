import { useDispatch, useSelector } from "react-redux";

import {
  setPrintZoneFocusedBaseMapId,
  setPropertiesRequestedView,
} from "Features/baseMaps/baseMapsSlice";

import {
  Box,
  Button,
  IconButton,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ArrowBack as BackIcon,
  CenterFocusStrong as CenterIcon,
  CropLandscape as LandscapeIcon,
  CropPortrait as PortraitIcon,
  DragIndicator as GripIcon,
  FitScreen as FitIcon,
} from "@mui/icons-material";

import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import FieldNumberCompact from "Features/threedMesh/components/FieldNumberCompact";

import useBaseMapPrintZoneEditor from "../hooks/useBaseMapPrintZoneEditor";
import getBaseMapDisplayName from "../utils/getBaseMapDisplayName";
import { PRINT_ZONE_FORMATS, formatPrintZoneScale } from "../utils/printZone";

// Edit toolbar of the PRINT ZONE of the selected base map, shown in place of
// ToolbarEditBaseMap while the print zone is the selection target
// (baseMaps.printZoneFocusedBaseMapId: sheet frame / sheet label click in the
// editor, or the « Zone d'impression » sub-panel open). Top to bottom:
//   - the title row (draggable): back to the base map toolbar, then the
//     breadcrumb « base map name › Zone d'impression »;
//   - the sheet: format, orientation and, on the right, its 1:N scale
//     (committed on blur / Enter; emptied = free);
//   - the actions on the image in the sheet: centre it, fit it (free scale
//     only), apply the sheet scale to the base map when they disagree.
// Same state and handlers as the properties sub-panel
// (useBaseMapPrintZoneEditor).
export default function ToolbarEditPrintZone({ baseMap, onDragStart }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Zone d'impression";
  const backS = "Retour au fond de plan";
  const landscapeS = "Paysage";
  const portraitS = "Portrait";
  const scaleS = "1 :";
  const scaleHintS =
    "Échelle de la feuille. Vide : libre, l'échelle suit la taille du fond de plan dans la feuille";
  const centerS = "Centrer";
  const centerHintS = "Centrer le fond de plan dans la feuille";
  const fitS = "Ajuster";
  const fitHintS = "Ajuster le fond de plan à la feuille";
  const fitDisabledS =
    "Videz l'échelle (libre) pour ajuster le fond de plan à la feuille";
  const applyScaleS = "Appliquer l'échelle";
  const applyScaleHintS =
    "Échelle non appliquée : calibre le fond de plan pour que la zone soit imprimée à cette échelle";

  // data

  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const {
    zone,
    locked,
    scaleMismatch,
    effectiveScale,
    handleFormatChange,
    handleOrientationChange,
    handleScaleChange,
    handleFit,
    handleCenter,
    handleApplyScale,
  } = useBaseMapPrintZoneEditor(baseMap);

  // helpers

  const readOnly = Boolean(isReadOnlyScope || viewerMode);
  const nameS = baseMap ? getBaseMapDisplayName(baseMap).label : "";
  const stop = (e) => e.stopPropagation();

  // handlers

  function handleBack() {
    dispatch(setPrintZoneFocusedBaseMapId(null));
    dispatch(setPropertiesRequestedView("main"));
  }

  function handleEnterBlur(e) {
    if (e.key === "Enter") e.target.blur?.();
  }

  // render

  if (!baseMap || !zone) return null;

  const toggleSx = { textTransform: "none", py: 0.25, px: 1 };
  const rowSx = {
    display: "flex",
    alignItems: "center",
    gap: 0.5,
    px: 0.75,
    py: 0.5,
    borderTop: "1px solid",
    borderColor: "divider",
  };
  const actionSx = {
    textTransform: "none",
    whiteSpace: "nowrap",
    color: "text.secondary",
    "&:hover": { bgcolor: "action.hover", color: "secondary.main" },
  };

  return (
    <Paper
      elevation={6}
      // Same width as ToolbarEditBaseMap: it stands where that one stood.
      sx={{
        borderRadius: 3,
        overflow: "hidden",
        width: 440,
        maxWidth: "calc(100vw - 32px)",
      }}
    >
      {/* Row 1 - title (draggable) */}
      <Box
        onMouseDown={onDragStart}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          pl: 0.5,
          pr: 1,
          height: 36,
          cursor: "grab",
          userSelect: "none",
          "&:active": { cursor: "grabbing" },
        }}
      >
        <GripIcon
          sx={{ fontSize: 16, flexShrink: 0, color: "panel.textLight" }}
        />
        <Tooltip title={backS}>
          <IconButton size="small" onMouseDown={stop} onClick={handleBack}>
            <BackIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
        {/* breadcrumb: the arrow goes back to the base map named first */}
        <Typography
          variant="body2"
          color="text.secondary"
          noWrap
          sx={{ minWidth: 0 }}
        >
          {nameS}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          ›
        </Typography>
        <Typography
          variant="body2"
          noWrap
          sx={{ fontWeight: 700, flexShrink: 0 }}
        >
          {titleS}
        </Typography>
      </Box>

      {/* Row 2 - the sheet: format, orientation, and its 1:N scale on the
          right (empty = free) */}
      <Box sx={rowSx} onKeyDown={handleEnterBlur}>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={zone.format}
          disabled={readOnly}
          onChange={handleFormatChange}
        >
          {PRINT_ZONE_FORMATS.map((format) => (
            <ToggleButton key={format} value={format} sx={toggleSx}>
              {format}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={zone.orientation}
          disabled={readOnly}
          onChange={handleOrientationChange}
        >
          <ToggleButton value="landscape" sx={{ p: 0.5 }}>
            <Tooltip title={landscapeS}>
              <LandscapeIcon sx={{ fontSize: 18 }} />
            </Tooltip>
          </ToggleButton>
          <ToggleButton value="portrait" sx={{ p: 0.5 }}>
            <Tooltip title={portraitS}>
              <PortraitIcon sx={{ fontSize: 18 }} />
            </Tooltip>
          </ToggleButton>
        </ToggleButtonGroup>
        <Box sx={{ flexGrow: 1 }} />
        <Tooltip title={scaleHintS}>
          <Box>
            <FieldNumberCompact
              label={scaleS}
              value={effectiveScale ? formatPrintZoneScale(effectiveScale) : ""}
              disabled={readOnly}
              onCommitText={handleScaleChange}
            />
          </Box>
        </Tooltip>
      </Box>

      {/* Row 3 - the image in the sheet: centre, fit, apply the scale */}
      {!readOnly && (
        <Box sx={{ ...rowSx, py: 0.25 }}>
          <Tooltip title={centerHintS}>
            <Button
              size="small"
              startIcon={<CenterIcon sx={{ fontSize: 16 }} />}
              onClick={handleCenter}
              sx={actionSx}
            >
              {centerS}
            </Button>
          </Tooltip>
          <Tooltip title={locked ? fitDisabledS : fitHintS}>
            <span>
              <Button
                size="small"
                startIcon={<FitIcon sx={{ fontSize: 16 }} />}
                onClick={handleFit}
                disabled={locked}
                sx={actionSx}
              >
                {fitS}
              </Button>
            </span>
          </Tooltip>
          <Box sx={{ flexGrow: 1 }} />
          {scaleMismatch && (
            <Tooltip title={applyScaleHintS}>
              <Button
                size="small"
                onClick={handleApplyScale}
                sx={{ ...actionSx, color: "warning.main" }}
              >
                {applyScaleS}
              </Button>
            </Tooltip>
          )}
        </Box>
      )}
    </Paper>
  );
}
