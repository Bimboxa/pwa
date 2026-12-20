import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setCapturePanelCondensed,
  setImageModeAspectRatio,
  setImageModeBorder,
  setImageModeHighRes,
  setImageModeLegendOverlay,
  setImageModePageFormat,
  setImageModeTitle,
  setImageModeTitleBlock,
} from "../mapEditorSlice";

import {
  selectImagesDisplayMode,
  selectImagesPhotosHidden,
  setImagesDisplayMode,
  setImagesPhotosHidden,
} from "Features/popperImages/popperImagesSlice";
import { IMAGES_DISPLAY_MODE_OPTIONS } from "Features/popperImages/constants/imagesDisplayModeOptions";

import {
  Box,
  ButtonBase,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ArrowDropDown,
  BorderOuter,
  BrandingWatermark,
  Close,
  Hd,
  CropLandscape,
  CropPortrait,
  CropSquare,
  ListAlt,
  Numbers,
  PhotoLibrary,
  Title,
  Tune,
  Wallpaper,
} from "@mui/icons-material";

import useExitCaptureTool from "../hooks/useExitCaptureTool";
import useCapturePageFormat from "../hooks/useCapturePageFormat";

// Width of the condensed band — read by RightPanelContainer to size the
// drawer when the capture tool is in its condensed format.
export const CAPTURE_TOOLBAR_WIDTH = 70;

const ASPECT_RATIO_OPTIONS = [
  { value: "LANDSCAPE", label: "Paysage", icon: <CropLandscape /> },
  { value: "SQUARE", label: "Carré", icon: <CropSquare /> },
  { value: "PORTRAIT", label: "Portrait", icon: <CropPortrait /> },
  // Frame ratio locked on the active base map's print zone sheet
  // (useCaptureAspectRatio resolves it to a number).
  { value: "BASE_MAP", label: "Fond de plan", icon: <Wallpaper /> },
];

// A4 and A3 share the same √2 aspect ratio: the frame on screen is identical,
// only the PDF export page size changes. Text-based "icons" (no crop icon
// carries the page size). A2..A0 are never picked by hand: they only show
// the print zone's sheet while the frame is locked on it (select disabled).
const pageFormatIconSx = { fontSize: 14, fontWeight: 600, lineHeight: 1 };
const pageFormatOption = (format) => ({
  value: format,
  label: format,
  icon: <Typography sx={pageFormatIconSx}>{format}</Typography>,
  // The text icon already says it all: the menu only shows the label.
  hideMenuIcon: true,
});
const PAGE_FORMAT_OPTIONS = [pageFormatOption("A4"), pageFormatOption("A3")];
const LOCKED_PAGE_FORMAT_OPTIONS = ["A4", "A3", "A2", "A1", "A0"].map(
  pageFormatOption
);

const IMAGES_MODE_OPTIONS = IMAGES_DISPLAY_MODE_OPTIONS.map(
  ({ key, label, Icon }) => ({ value: key, label, icon: <Icon /> })
);

const ITEM_SX = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 0.25,
  width: 1,
  py: 1,
  px: 0.5,
  color: "common.white",
  transition: "all 0.15s ease",
  "&:hover": { opacity: 1, bgcolor: "rgba(255,255,255,0.08)" },
};

const LABEL_SX = {
  color: "common.white",
  fontSize: "0.65rem",
  lineHeight: 1.2,
  textAlign: "center",
};

// Row layout of the band: the buttons keep a fixed width and the band scrolls
// sideways, the group dividers turn vertical.
const HORIZONTAL_SX = {
  flexDirection: "row",
  py: 0,
  px: 1,
  overflowX: "auto",
  overflowY: "hidden",
  "& > .MuiButtonBase-root": { width: 60, flexShrink: 0 },
  "& > .MuiDivider-root": {
    width: "auto",
    alignSelf: "stretch",
    my: 1.5,
    borderBottomWidth: 0,
    borderRightWidth: "thin",
  },
};

// One button of the band: icon over a small white caption. `active` renders
// the "pressed" state of the toggles (same visual language as
// VerticalMenuViewers: full opacity + translucent white background).
function ToolbarButton({ icon, label, tooltip, active, onClick }) {
  return (
    <Tooltip title={tooltip ?? label} placement="left">
      <ButtonBase
        onClick={onClick}
        sx={{
          ...ITEM_SX,
          opacity: active === false ? 0.5 : 1,
          bgcolor: active ? "rgba(255,255,255,0.16)" : "transparent",
        }}
      >
        <Box sx={{ fontSize: 22, display: "flex", alignItems: "center" }}>
          {icon}
        </Box>
        <Typography variant="caption" sx={LABEL_SX}>
          {label}
        </Typography>
      </ButtonBase>
    </Tooltip>
  );
}

// Recap icon of the current value + a small arrow opening the option menu.
// `disabled` greys the recap out and keeps the menu closed (value driven by
// something else, e.g. the page format following the print zone).
function ToolbarSelect({
  label,
  tooltip,
  options,
  value,
  onChange,
  disabled = false,
  horizontal = false,
}) {
  const [anchorEl, setAnchorEl] = useState(null);

  const selected = options.find((option) => option.value === value);

  function handleSelect(option) {
    setAnchorEl(null);
    if (option.value !== value) onChange(option.value);
  }

  return (
    <>
      <Tooltip title={tooltip ?? label} placement="left">
        <ButtonBase
          onClick={(e) => {
            if (!disabled) setAnchorEl(e.currentTarget);
          }}
          sx={{ ...ITEM_SX, opacity: disabled ? 0.5 : 1 }}
        >
          <Box sx={{ display: "flex", alignItems: "center" }}>
            <Box sx={{ fontSize: 22, display: "flex", alignItems: "center" }}>
              {selected?.icon}
            </Box>
            <ArrowDropDown sx={{ fontSize: 16, ml: -0.25 }} />
          </Box>
          <Typography variant="caption" sx={LABEL_SX}>
            {label}
          </Typography>
        </ButtonBase>
      </Tooltip>

      <Menu
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={
          horizontal
            ? { vertical: "top", horizontal: "center" }
            : { vertical: "center", horizontal: "left" }
        }
        transformOrigin={
          horizontal
            ? { vertical: "bottom", horizontal: "center" }
            : { vertical: "center", horizontal: "right" }
        }
      >
        {options.map((option) => (
          <MenuItem
            key={option.value}
            dense
            selected={option.value === value}
            disabled={option.disabled}
            onClick={() => handleSelect(option)}
          >
            {!option.hideMenuIcon && <ListItemIcon>{option.icon}</ListItemIcon>}
            <ListItemText>{option.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function BandDivider() {
  return (
    <Divider
      flexItem
      sx={{
        width: "60%",
        alignSelf: "center",
        borderColor: "rgba(255,255,255,0.2)",
      }}
    />
  );
}

// Condensed format of the capture tool's right panel: a black band of icon
// buttons for the options used while framing (frame, border, title, legend,
// high definition), grouped by dividers. The export format is picked from the
// capture button's dropdown (ButtonSaveCapture). The full tabbed panel
// (PanelCaptureTool) stays one click away via "Options"; every other setting
// (file name, logo, labels, filters) lives there only.
// `horizontal` lays the same buttons out in a scrollable row (phone layout in
// portrait: the band floats at the bottom of the editor).
export default function ToolbarCaptureCondensed({ horizontal = false }) {
  const dispatch = useDispatch();

  // strings

  const closeS = "Fermer";
  const frameS = "Cadre";
  const pageFormatS = "Format";
  const borderS = "Bordure";
  const titleS = "Titre";
  const titleBlockS = "Cartouche";
  const legendS = "Légende";
  const qtiesS = "Qtés";
  const photosS = "Photos";
  const photosModeS = "Mode photos";
  const highResS = "HD";
  const optionsS = "Options";

  // data

  const aspectRatio = useSelector((s) => s.mapEditor.imageModeAspectRatio);
  const pageFormat = useSelector((s) => s.mapEditor.imageModePageFormat);
  // Frame locked on the base map: the PDF page follows the print zone sheet.
  const { format: resolvedPageFormat, locked: pageFormatLocked } =
    useCapturePageFormat();
  const border = useSelector((s) => s.mapEditor.imageModeBorder);
  const title = useSelector((s) => s.mapEditor.imageModeTitle);
  const titleBlock = useSelector((s) => s.mapEditor.imageModeTitleBlock);
  const legendOverlay = useSelector((s) => s.mapEditor.imageModeLegendOverlay);
  // Photos (IMAGE annotations) shown / hidden — same state as the count
  // pill of PopperImages (in situ / ex situ and the links are set there).
  const photosHidden = useSelector(selectImagesPhotosHidden);
  const imagesDisplayMode = useSelector(selectImagesDisplayMode);
  const highRes = useSelector((s) => s.mapEditor.imageModeHighRes);

  // helpers

  const titleVisible = Boolean(title?.visible);
  const titleBlockVisible = Boolean(titleBlock?.visible);
  const legendVisible = legendOverlay?.visible ?? true;
  const showQty = legendOverlay?.showQty ?? true;

  // handlers

  const exitCaptureTool = useExitCaptureTool();

  function handleToggleBorder() {
    dispatch(setImageModeBorder(!border));
  }

  function handleToggleTitle() {
    dispatch(setImageModeTitle({ visible: !titleVisible }));
  }

  function handleToggleTitleBlock() {
    dispatch(setImageModeTitleBlock({ visible: !titleBlockVisible }));
  }

  // setImageModeLegendOverlay replaces the whole object: spread the current one
  function handleToggleLegend() {
    dispatch(
      setImageModeLegendOverlay({ ...legendOverlay, visible: !legendVisible })
    );
  }

  function handleToggleShowQty() {
    dispatch(
      setImageModeLegendOverlay({ ...legendOverlay, showQty: !showQty })
    );
  }

  // render

  return (
    <Box
      sx={{
        width: 1,
        height: 1,
        bgcolor: "common.black",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 0.5,
        py: 1,
        overflowY: "auto",
        ...(horizontal && HORIZONTAL_SX),
      }}
    >
      {/* 1. quitter le mode capture */}
      <ToolbarButton
        icon={<Close />}
        label={closeS}
        tooltip="Quitter le mode capture"
        onClick={exitCaptureTool}
      />

      <BandDivider />

      {/* 2. paramètres du cadre */}
      <ToolbarSelect
        horizontal={horizontal}
        label={frameS}
        tooltip="Format du cadre"
        options={ASPECT_RATIO_OPTIONS}
        value={aspectRatio}
        onChange={(value) => dispatch(setImageModeAspectRatio(value))}
      />
      <ToolbarSelect
        horizontal={horizontal}
        label={pageFormatS}
        tooltip={
          pageFormatLocked
            ? "Format de la zone d'impression"
            : "Format de la page PDF"
        }
        options={
          pageFormatLocked ? LOCKED_PAGE_FORMAT_OPTIONS : PAGE_FORMAT_OPTIONS
        }
        value={pageFormatLocked ? resolvedPageFormat : pageFormat}
        onChange={(value) => dispatch(setImageModePageFormat(value))}
        disabled={pageFormatLocked}
      />
      <ToolbarButton
        icon={<BorderOuter />}
        label={borderS}
        tooltip={border ? "Masquer la bordure" : "Afficher la bordure"}
        active={border}
        onClick={handleToggleBorder}
      />
      <ToolbarButton
        icon={<Title />}
        label={titleS}
        tooltip={titleVisible ? "Masquer le titre" : "Afficher le titre"}
        active={titleVisible}
        onClick={handleToggleTitle}
      />
      <ToolbarButton
        icon={<BrandingWatermark />}
        label={titleBlockS}
        tooltip={
          titleBlockVisible ? "Masquer le cartouche" : "Afficher le cartouche"
        }
        active={titleBlockVisible}
        onClick={handleToggleTitleBlock}
      />

      <BandDivider />

      {/* 3. bloc légende */}
      <ToolbarButton
        icon={<ListAlt />}
        label={legendS}
        tooltip={legendVisible ? "Masquer la légende" : "Afficher la légende"}
        active={legendVisible}
        onClick={handleToggleLegend}
      />
      <ToolbarButton
        icon={<Numbers />}
        label={qtiesS}
        tooltip={showQty ? "Masquer les quantités" : "Afficher les quantités"}
        active={showQty}
        onClick={handleToggleShowQty}
      />
      <ToolbarButton
        icon={<PhotoLibrary />}
        label={photosS}
        tooltip={photosHidden ? "Afficher les photos" : "Masquer les photos"}
        active={!photosHidden}
        onClick={() => dispatch(setImagesPhotosHidden(!photosHidden))}
      />
      {/* Same display mode as the bottom bar selector, hidden while framing. */}
      <ToolbarSelect
        horizontal={horizontal}
        label={photosModeS}
        tooltip="Affichage des photos : in situ, overlay ou zones"
        options={IMAGES_MODE_OPTIONS}
        value={imagesDisplayMode}
        onChange={(value) => dispatch(setImagesDisplayMode(value))}
        disabled={photosHidden}
      />

      <BandDivider />

      {/* 4. haute définition (same state as the panel's switch) */}
      <ToolbarButton
        icon={<Hd />}
        label={highResS}
        tooltip={
          highRes
            ? "Désactiver la haute définition"
            : "Activer la haute définition"
        }
        active={highRes}
        onClick={() => dispatch(setImageModeHighRes(!highRes))}
      />

      <BandDivider />

      {/* 5. panneau complet */}
      <ToolbarButton
        icon={<Tune />}
        label={optionsS}
        tooltip="Plus d'options"
        onClick={() => dispatch(setCapturePanelCondensed(false))}
      />
    </Box>
  );
}
