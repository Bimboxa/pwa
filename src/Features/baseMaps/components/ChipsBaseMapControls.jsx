import { useState } from "react";

import {
  Box,
  Checkbox,
  Divider,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import ContentCutIcon from "@mui/icons-material/ContentCut";
import LayersIcon from "@mui/icons-material/Layers";
import PolylineIcon from "@mui/icons-material/Polyline";
import ViewInArIcon from "@mui/icons-material/ViewInAr";

// ---------------------------------------------------------------------------
// ChipsBaseMapControls — the display controls of ONE base map, left to
// right: « 3D » button | annotations badge | clip box button | clipping
// plane button | vectors button (+ menu of the layers of the source file) |
// image eye. Rendered as a fragment: the host lays them out (flex row) — a
// row of the base maps list (RowBaseMapInList) and the edit toolbar of the
// selected base map (ToolbarEditBaseMap).
// Presentational: each descriptor comes from useBaseMapRowToggles and is
// null when the control does not apply. `dark`: on the dark background of
// the main row of the list. `keepEyeSlot`: the image eye sits in a fixed
// slot, kept empty when it does not apply (columns of a list aligned).
// ---------------------------------------------------------------------------

const SLOT_SIZE = 22;

export default function ChipsBaseMapControls({
  dark = false,
  keepEyeSlot = false,
  imageEye, // null | { on, onToggle }
  annotationsBadge, // null | { count, on, onToggle } — onToggle null = plain
  scanButton, // null | { on, disabled, disabledTooltip?, onToggle }
  // null | { on, onToggle, layers?: [{ name, count, on }], onToggleLayer?,
  // onSetAllLayers? } — imported vectors shown, layers of the source file
  vectorButton = null,
  clipButton = null, // null | { on, onToggle } — cut by this base map (3D)
  clipBoxButton = null, // null | { on, onToggle } — clip box shown (3D)
}) {
  // strings

  const hideImageS = "Masquer l'image du fond de plan";
  const showImageS = "Afficher l'image du fond de plan";
  const hideAnnotationsS = "Masquer les annotations";
  const showAnnotationsS = "Afficher les annotations";
  const hideScanS = "Masquer la 3D du fond de plan (scan ou maillage)";
  const showScanS = "Afficher la 3D du fond de plan (scan ou maillage)";
  const scanOffS = "3D non affichée (Affichage 3D : projection / masqué)";
  const hideVectorS = "Masquer les données vectorielles du fond de plan";
  const showVectorS = "Afficher les données vectorielles du fond de plan";
  const vectorLayersS = "Calques du fichier importé";
  const allLayersS = "Tout afficher";
  const noLayersS = "Tout masquer";
  const clipBoxOnS = "Masquer la boîte de coupe";
  const clipBoxOffS = "Afficher la boîte de coupe";
  const clipOnS = "Désactiver la coupe par ce fond de plan";
  const clipOffS =
    "Activer la coupe par ce fond de plan (masque les annotations et le nuage de points hors de sa tranche)";

  // state

  const [layersAnchorEl, setLayersAnchorEl] = useState(null);

  // helpers

  const vectorLayers = vectorButton?.layers ?? [];
  const badgeOn = Boolean(annotationsBadge?.on);
  const badgeClickable = Boolean(annotationsBadge?.onToggle);

  // handlers

  function stop(e, fn) {
    e.stopPropagation();
    fn?.();
  }

  // Small on / off chip of the controls (« 3D »).
  function renderToggleChip({ button, label, tooltip }) {
    return (
      <Tooltip title={tooltip} disableInteractive>
        <Box
          role="button"
          aria-disabled={button.disabled || undefined}
          onClick={(e) => stop(e, button.disabled ? null : button.onToggle)}
          sx={{
            px: 0.75,
            py: 0.125,
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            bgcolor: button.on ? "secondary.main" : "transparent",
            border: "1px solid",
            borderColor: button.on
              ? "transparent"
              : dark
                ? "rgba(255,255,255,0.25)"
                : "divider",
            opacity: button.disabled ? (dark ? 0.6 : 0.4) : 1,
            cursor: button.disabled ? "default" : "pointer",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight: 600,
              lineHeight: 1.4,
              color: button.on
                ? "secondary.contrastText"
                : dark
                  ? "grey.400"
                  : "text.disabled",
            }}
          >
            {label}
          </Typography>
        </Box>
      </Tooltip>
    );
  }

  // render

  const eye = imageEye ? (
    <Tooltip title={imageEye.on ? hideImageS : showImageS} disableInteractive>
      {/* Same "layer" chip as the top bar base map selector: filled
          in secondary while the image is shown, outlined otherwise. */}
      <Box
        role="button"
        onClick={(e) => stop(e, imageEye.onToggle)}
        sx={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 20,
          height: 20,
          borderRadius: "50%",
          border: "1px solid",
          borderColor: imageEye.on || dark ? "transparent" : "panel.border",
          bgcolor: imageEye.on
            ? "secondary.main"
            : dark
              ? "grey.700"
              : "transparent",
          color: imageEye.on
            ? "secondary.contrastText"
            : dark
              ? "grey.400"
              : "text.disabled",
          cursor: "pointer",
          transition: "0.2s",
          "&:hover": {
            filter: "brightness(1.15)",
            borderColor: imageEye.on || dark ? "transparent" : "text.secondary",
          },
        }}
      >
        <LayersIcon sx={{ fontSize: 13 }} />
      </Box>
    </Tooltip>
  ) : null;

  return (
    <>
      {/* « 3D » button — base maps carrying a 3D model (point cloud or
          mesh), left of the badge */}
      {scanButton &&
        renderToggleChip({
          button: scanButton,
          label: "3D",
          tooltip: scanButton.disabled
            ? (scanButton.disabledTooltip ?? scanOffS)
            : scanButton.on
              ? hideScanS
              : showScanS,
        })}

      {/* Annotations badge */}
      {annotationsBadge && (
        <Tooltip
          title={
            badgeClickable
              ? badgeOn
                ? hideAnnotationsS
                : showAnnotationsS
              : ""
          }
          disableInteractive
        >
          <Box
            role={badgeClickable ? "button" : undefined}
            onClick={
              badgeClickable
                ? (e) => stop(e, annotationsBadge.onToggle)
                : (e) => e.stopPropagation()
            }
            sx={{
              minWidth: 24,
              px: 0.75,
              py: 0.125,
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              bgcolor:
                badgeClickable && badgeOn ? "secondary.main" : "transparent",
              border: "1px solid",
              borderColor:
                badgeClickable && badgeOn
                  ? "transparent"
                  : dark
                    ? "rgba(255,255,255,0.25)"
                    : "divider",
              cursor: badgeClickable ? "pointer" : "default",
            }}
          >
            <Typography
              variant="caption"
              sx={{
                fontWeight: 600,
                lineHeight: 1.4,
                fontFamily: "monospace",
                color:
                  badgeClickable && badgeOn
                    ? "secondary.contrastText"
                    : badgeClickable
                      ? dark
                        ? "grey.400"
                        : "text.disabled"
                      : annotationsBadge.count > 0
                        ? "secondary.main"
                        : dark
                          ? "grey.500"
                          : "panel.countEmpty",
              }}
            >
              {annotationsBadge.count}
            </Typography>
          </Box>
        </Tooltip>
      )}

      {/* Round chips, same look as the image eye. Clipping plane (3D): the
          clip box toggle (only while the cut is on), then the scissors (the
          cut). Vectors: base maps imported from a vector file. */}
      {[
        clipBoxButton && {
          ...clipBoxButton,
          key: "clipBox",
          title: clipBoxButton.on ? clipBoxOnS : clipBoxOffS,
          icon: <ViewInArIcon sx={{ fontSize: 13 }} />,
        },
        clipButton && {
          ...clipButton,
          key: "clip",
          title: clipButton.on ? clipOnS : clipOffS,
          icon: <ContentCutIcon sx={{ fontSize: 12 }} />,
        },
        vectorButton && {
          ...vectorButton,
          key: "vector",
          title: vectorButton.on ? hideVectorS : showVectorS,
          icon: <PolylineIcon sx={{ fontSize: 13 }} />,
        },
      ]
        .filter(Boolean)
        .map((chip) => (
          <Tooltip key={chip.key} title={chip.title} disableInteractive>
            <Box
              role="button"
              onClick={(e) => stop(e, chip.onToggle)}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 20,
                height: 20,
                flexShrink: 0,
                borderRadius: "50%",
                border: "1px solid",
                borderColor: chip.on || dark ? "transparent" : "panel.border",
                bgcolor: chip.on
                  ? "secondary.main"
                  : dark
                    ? "grey.700"
                    : "transparent",
                color: chip.on
                  ? "secondary.contrastText"
                  : dark
                    ? "grey.400"
                    : "text.disabled",
                cursor: "pointer",
                transition: "0.2s",
                "&:hover": {
                  filter: "brightness(1.15)",
                  borderColor:
                    chip.on || dark ? "transparent" : "text.secondary",
                },
              }}
            >
              {chip.icon}
            </Box>
          </Tooltip>
        ))}

      {/* Layers of the imported file: shown / hidden one by one */}
      {vectorLayers.length > 0 && (
        <>
          <Tooltip title={vectorLayersS} disableInteractive>
            <Box
              role="button"
              onClick={(e) => {
                e.stopPropagation();
                setLayersAnchorEl(e.currentTarget);
              }}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 14,
                height: 20,
                ml: -0.5,
                flexShrink: 0,
                borderRadius: "4px",
                color: dark ? "grey.400" : "text.secondary",
                cursor: "pointer",
                "&:hover": { bgcolor: dark ? "#444" : "action.hover" },
              }}
            >
              <ArrowDropDownIcon sx={{ fontSize: 18 }} />
            </Box>
          </Tooltip>
          <Menu
            anchorEl={layersAnchorEl}
            open={Boolean(layersAnchorEl)}
            onClose={() => setLayersAnchorEl(null)}
            onClick={(e) => e.stopPropagation()}
            slotProps={{ paper: { sx: { maxHeight: 360 } } }}
          >
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ px: 2, display: "block" }}
            >
              {vectorLayersS}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, px: 2, py: 0.5 }}>
              {[
                { label: allLayersS, on: true },
                { label: noLayersS, on: false },
              ].map((action) => (
                <Typography
                  key={action.label}
                  variant="caption"
                  role="button"
                  onClick={() => vectorButton.onSetAllLayers?.(action.on)}
                  sx={{
                    color: "secondary.main",
                    cursor: "pointer",
                    "&:hover": { textDecoration: "underline" },
                  }}
                >
                  {action.label}
                </Typography>
              ))}
            </Box>
            <Divider />
            {vectorLayers.map((layer) => (
              <MenuItem
                key={layer.name}
                dense
                onClick={() => vectorButton.onToggleLayer?.(layer.name)}
                sx={{ py: 0 }}
              >
                <Checkbox
                  size="small"
                  checked={layer.on}
                  disableRipple
                  sx={{ p: 0.5, mr: 0.5 }}
                />
                <ListItemText
                  primary={layer.name}
                  slotProps={{ primary: { variant: "body2" } }}
                />
                {layer.count != null && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ ml: 2, fontFamily: "monospace" }}
                  >
                    {layer.count}
                  </Typography>
                )}
              </MenuItem>
            ))}
          </Menu>
        </>
      )}

      {/* Image eye — far right */}
      {keepEyeSlot ? (
        <Box
          sx={{
            width: SLOT_SIZE,
            height: SLOT_SIZE,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {eye}
        </Box>
      ) : (
        eye
      )}
    </>
  );
}
