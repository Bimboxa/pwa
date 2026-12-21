import {
  Box,
  Button,
  Tooltip,
  Typography,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  CropLandscape as LandscapeIcon,
  CropPortrait as PortraitIcon,
} from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import FieldTextV2 from "Features/form/components/FieldTextV2";

import useBaseMapPrintZoneEditor, {
  PRINT_ZONE_SCALE_PRESETS,
} from "../hooks/useBaseMapPrintZoneEditor";
import { PRINT_ZONE_FORMATS, formatPrintZoneScale } from "../utils/printZone";

// « Zone d'impression » of a base map (body of PanelBaseMapPrintZone): the
// physical sheet (format,
// orientation, optional 1:N scale) the image is positioned on. Every base
// map has one (stored, else resolved from the PDF page / A3 landscape by
// BaseMap.getPrintZone); « Réinitialiser » drops the stored one. The image
// is also dragged on the sheet in the map editor (PrintZoneLayer); both go
// through useUpdateBaseMapPrintZone (state + handlers shared with the edit
// toolbar: useBaseMapPrintZoneEditor). Hidden for photo base maps.
export default function SectionBaseMapPrintZone({ baseMap }) {
  // strings

  const defaultPdfS = "Par défaut : page du PDF";
  const defaultS = "Par défaut : A3 paysage ajusté à l'image";
  const formatS = "Format";
  const orientationS = "Orientation";
  const landscapeS = "Paysage";
  const portraitS = "Portrait";
  const scaleS = "Échelle de la feuille";
  const freeS = "Libre";
  const customScaleS = "Autre";
  const lockedS =
    "Feuille fixée à cette échelle : le fond de plan est mis à l'échelle";
  const freeHintS =
    "Libre : l'échelle suit la taille du fond de plan dans la feuille";
  const notAppliedS = "Échelle non appliquée au fond de plan";
  const fitS = "Ajuster le fond de plan à la feuille";
  const fitDisabledS =
    "Passez l'échelle en « Libre » pour ajuster le fond de plan à la feuille";
  const centerS = "Centrer le fond de plan";
  const applyScaleS = "Appliquer l'échelle au fond de plan";
  const applyScaleHintS =
    "Calibre le fond de plan pour que la zone soit imprimée à cette échelle";
  const resetS = "Réinitialiser";

  // data

  const {
    zone,
    isStored,
    isDefaultFromPdf,
    locked,
    derivedScale,
    scaleMismatch,
    presetValue,
    effectiveScale,
    handlePresetChange,
    handleFormatChange,
    handleOrientationChange,
    handleScaleChange,
    handleFit,
    handleCenter,
    handleApplyScale,
    handleReset,
  } = useBaseMapPrintZoneEditor(baseMap);

  // helpers

  const sizeS = zone
    ? `${Math.round(zone.width)} × ${Math.round(zone.height)} px` +
      (derivedScale ? ` — 1 : ${formatPrintZoneScale(derivedScale)}` : "")
    : "";
  const scalePresets = PRINT_ZONE_SCALE_PRESETS;

  // render

  if (!baseMap || baseMap.isPhoto || !zone) return null;

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {!isStored && (
          <Typography variant="caption" color="text.secondary">
            {isDefaultFromPdf ? defaultPdfS : defaultS}
          </Typography>
        )}

        <Box>
          <Typography variant="caption" color="text.secondary">
            {formatS}
          </Typography>
          <ToggleButtonGroup
            value={zone.format}
            exclusive
            onChange={handleFormatChange}
            size="small"
            fullWidth
          >
            {PRINT_ZONE_FORMATS.map((f) => (
              <ToggleButton key={f} value={f}>
                <Typography variant="body2">{f}</Typography>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>

        <Box>
          <Typography variant="caption" color="text.secondary">
            {orientationS}
          </Typography>
          <ToggleButtonGroup
            value={zone.orientation}
            exclusive
            onChange={handleOrientationChange}
            size="small"
            fullWidth
          >
            <ToggleButton value="landscape">
              <LandscapeIcon fontSize="small" sx={{ mr: 0.5 }} />
              <Typography variant="body2">{landscapeS}</Typography>
            </ToggleButton>
            <ToggleButton value="portrait">
              <PortraitIcon fontSize="small" sx={{ mr: 0.5 }} />
              <Typography variant="body2">{portraitS}</Typography>
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <Box>
          <Typography variant="caption" color="text.secondary">
            {scaleS}
          </Typography>
          <ToggleButtonGroup
            value={presetValue}
            exclusive
            onChange={handlePresetChange}
            size="small"
            fullWidth
          >
            {scalePresets.map((n) => (
              <ToggleButton key={n} value={String(n)}>
                <Typography variant="body2">1:{n}</Typography>
              </ToggleButton>
            ))}
            {presetValue === "custom" && (
              <ToggleButton value="custom">
                <Typography variant="body2">{customScaleS}</Typography>
              </ToggleButton>
            )}
            <ToggleButton value="free">
              <Typography variant="body2">{freeS}</Typography>
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>
        <FieldTextV2
          label="1 :"
          value={effectiveScale ? formatPrintZoneScale(effectiveScale) : ""}
          onChange={handleScaleChange}
          options={{
            showAsLabelAndField: true,
            changeOnBlur: true,
            hideMic: true,
            placeholder: "50, 100, …",
          }}
        />
        {locked && !scaleMismatch && (
          <Typography variant="caption" color="text.secondary">
            {lockedS}
          </Typography>
        )}
        {!(zone.scale > 0) && (
          <Typography variant="caption" color="text.secondary">
            {freeHintS}
          </Typography>
        )}
        {scaleMismatch && (
          <Typography variant="caption" color="warning.main">
            {notAppliedS}
          </Typography>
        )}

        <Typography variant="caption" color="text.secondary">
          {sizeS}
        </Typography>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Tooltip title={locked ? fitDisabledS : ""}>
            <span>
              <Button
                size="small"
                variant="outlined"
                onClick={handleFit}
                disabled={locked}
              >
                {fitS}
              </Button>
            </span>
          </Tooltip>
          <Button size="small" variant="outlined" onClick={handleCenter}>
            {centerS}
          </Button>
          {scaleMismatch && (
            <Tooltip title={applyScaleHintS}>
              <Button
                size="small"
                variant="contained"
                onClick={handleApplyScale}
              >
                {applyScaleS}
              </Button>
            </Tooltip>
          )}
        </Box>

        {isStored && (
          <Button
            size="small"
            onClick={handleReset}
            sx={{ alignSelf: "flex-start" }}
          >
            {resetS}
          </Button>
        )}
      </Box>
    </WhiteSectionGeneric>
  );
}
