import {
  Box,
  Typography,
  Switch,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import { Block as NoneIcon } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import { BandHatchIcon, BandDotsIcon } from "./SupportSymbolIcons";

const BAND_STYLE_OPTIONS = [
  { value: "NONE", title: "Bande pleine", Icon: NoneIcon },
  { value: "HATCH_45", title: "Traits à 45°", Icon: BandHatchIcon, angle: 45 },
  { value: "HATCH_90", title: "Traits à 90°", Icon: BandHatchIcon, angle: 90 },
  {
    value: "HATCH_135",
    title: "Traits à 135°",
    Icon: BandHatchIcon,
    angle: 135,
  },
  { value: "DOTS", title: "Points", Icon: BandDotsIcon },
];

// Compact "Bande" editor of a STRIP: the band style (filled / strokes at
// 45° · 90° · 135° to the band / dots) and the "outward" switch. Shared by the
// template form (FieldAnnotationTemplateBand) and the annotation panel
// (FieldAnnotationBand).
//
//   config: { style, outward } (getAnnotationBandConfig)
//   onChange(changes)  — the changed keys only
//   disabled           — whole section read-only (locked by the template)
//   endAction          — trailing node (padlock, reset…)
export default function FieldBandCompact({
  config,
  onChange,
  disabled = false,
  endAction,
}) {
  // strings

  const titleS = "Bande";
  const outwardS = "Orienter vers l'extérieur";
  const outwardHelperS =
    "Motif placé du côté opposé à la surface longée par la bande";

  // handlers

  function handleStyleChange(e, newStyle) {
    if (newStyle === null) return;
    onChange({ style: newStyle });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {titleS}
        </Typography>

        <ToggleButtonGroup
          value={config.style}
          exclusive
          onChange={handleStyleChange}
          size="small"
          disabled={disabled}
          sx={{
            flexShrink: 0,
            bgcolor: "action.hover",
            "& .MuiToggleButton-root": {
              border: "none",
              borderRadius: 1.5,
              px: 0.75,
              py: 0.5,
            },
          }}
        >
          {BAND_STYLE_OPTIONS.map(({ value, title, Icon, angle }) => (
            <ToggleButton key={value} value={value} title={title}>
              <Icon fontSize="small" {...(angle ? { angle } : {})} />
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        {endAction}
      </Box>

      <Box
        sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5 }}
        title={outwardHelperS}
      >
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {outwardS}
        </Typography>
        <Switch
          size="small"
          checked={Boolean(config.outward)}
          disabled={disabled}
          onChange={(e) => onChange({ outward: e.target.checked })}
        />
      </Box>
    </WhiteSectionGeneric>
  );
}
