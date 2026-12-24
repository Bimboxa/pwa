import { useState } from "react";

import {
  Box,
  Typography,
  Popover,
  Slider,
  ButtonBase,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  Texture as HatchingIcon,
  Square as SolidIcon,
  Grain as PatternIcon,
} from "@mui/icons-material";

import ColorPickerContent from "Features/colors/components/ColorPickerContent";
import WhiteSectionGeneric from "./WhiteSectionGeneric";
import StyleGroupLock from "./StyleGroupLock";
import PopoverFillPattern from "Features/fillPatterns/components/PopoverFillPattern";
import { FILL_FIELDS } from "Features/form/utils/styleFieldGroups";
import { FILL_TYPE_PATTERN } from "Features/fillPatterns/constants/fillPatternConstants";

const FILL_TYPES = [
  { value: "SOLID", title: "Plein" },
  { value: "HATCHING", title: "Hachures droite" },
  { value: "HATCHING_LEFT", title: "Hachures gauche" },
];

// Compact single-line fill editor: the fill type (motif) stays visible, and a
// colour·opacité swatch opens the shared colour popover (branded palette + hex +
// opacity). An optional global lock (shown when onOverrideFieldsChange is passed)
// locks/unlocks colour + type + opacity together for the template.
//
// The last type, « Motif » (fillType PATTERN), opens the pattern picker:
// hatch patterns in the PAT model (built-in or imported .pat files), embedded
// in the value as fillPattern + fillPatternScale. They follow the fillType
// lock (no padlock of their own).
//
//   value: { fillColor, fillType, fillOpacity,    (fillOpacity is 0..1)
//            fillPattern, fillPatternScale }
//   onChange(nextValue)                            — emits the full merged value
//   overrideFields / onOverrideFieldsChange        — optional template override lock
//   disabledFields                                 — optional: grey out & disable fields
export default function FieldFillCompact({
  value,
  onChange,
  label = "Remplissage",
  overrideFields,
  onOverrideFieldsChange,
  disabledFields,
}) {
  const {
    fillColor = "#ffffff",
    fillType = "SOLID",
    fillOpacity = 1,
    fillPattern = null,
    fillPatternScale,
  } = value ?? {};

  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);
  const [patternAnchorEl, setPatternAnchorEl] = useState(null);

  const opacityPct = Math.round((fillOpacity ?? 1) * 100);

  const isDisabled = (field) =>
    Array.isArray(disabledFields) && disabledFields.includes(field);
  const colorDisabled = isDisabled("fillColor");
  const typeDisabled = isDisabled("fillType");
  const opacityDisabled = isDisabled("fillOpacity");

  const disabledSx = { opacity: 0.4, pointerEvents: "none" };

  // handlers

  function handleColorChange(hex) {
    onChange({ ...value, fillColor: hex });
  }
  function handleTypeChange(e, newType) {
    if (newType !== null) onChange({ ...value, fillType: newType });
  }
  // « Motif » button: always opens the picker (even when already selected);
  // the type only switches once a pattern is known.
  function handlePatternClick(e) {
    e.preventDefault(); // the group must not toggle the type by itself
    setPatternAnchorEl(e.currentTarget);
    if (fillPattern && fillType !== FILL_TYPE_PATTERN) {
      onChange({ ...value, fillType: FILL_TYPE_PATTERN });
    }
  }
  function handlePatternChange(pattern) {
    onChange({ ...value, ...pattern, fillType: FILL_TYPE_PATTERN });
  }
  function handleOpacityChange(pct) {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    onChange({ ...value, fillOpacity: clamped / 100 });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {label}
        </Typography>

        {/* fill type (motif) — always visible */}
        <ToggleButtonGroup
          value={fillType}
          exclusive
          onChange={handleTypeChange}
          size="small"
          disabled={typeDisabled}
          sx={{
            bgcolor: "action.hover",
            "& .MuiToggleButton-root": {
              border: "none",
              borderRadius: 1.5,
              px: 1,
              py: 0.5,
            },
          }}
        >
          {FILL_TYPES.map((t) => (
            <ToggleButton key={t.value} value={t.value} title={t.title}>
              {t.value === "SOLID" ? (
                <SolidIcon fontSize="small" />
              ) : (
                <HatchingIcon
                  fontSize="small"
                  sx={
                    t.value === "HATCHING_LEFT"
                      ? { transform: "scaleX(-1)" }
                      : undefined
                  }
                />
              )}
            </ToggleButton>
          ))}
          <ToggleButton
            value={FILL_TYPE_PATTERN}
            title={
              fillType === FILL_TYPE_PATTERN && fillPattern?.name
                ? `Motif : ${fillPattern.name}`
                : "Motif (hachures croisées, béton, fichier .pat…)"
            }
            onClick={handlePatternClick}
          >
            <PatternIcon fontSize="small" />
          </ToggleButton>
        </ToggleButtonGroup>

        {/* colour + opacity swatch → popover */}
        <ButtonBase
          onClick={(e) => setAnchorEl(e.currentTarget)}
          disabled={colorDisabled && opacityDisabled}
          title={
            colorDisabled
              ? "Couleur verrouillée par le gabarit (opacité modifiable)"
              : "Couleur et opacité"
          }
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            height: 30,
            pl: 0.5,
            pr: 1,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1.5,
          }}
        >
          <Box
            sx={{
              width: 20,
              height: 20,
              borderRadius: 1,
              bgcolor: fillColor,
              opacity: fillOpacity,
              boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)",
            }}
          />
          <Typography
            variant="caption"
            sx={{ fontWeight: "bold", color: "text.secondary" }}
          >
            {opacityPct}%
          </Typography>
        </ButtonBase>

        <StyleGroupLock
          fields={FILL_FIELDS}
          overrideFields={overrideFields}
          onOverrideFieldsChange={onOverrideFieldsChange}
          disabledFields={disabledFields}
          lockTitle="Verrouiller couleur, motif et opacité pour le gabarit"
        />
      </Box>

      <PopoverFillPattern
        open={Boolean(patternAnchorEl)}
        anchorEl={patternAnchorEl}
        onClose={() => setPatternAnchorEl(null)}
        value={{ fillPattern, fillPatternScale }}
        onChange={handlePatternChange}
        color={fillColor}
      />

      {/* colour + opacity popover */}
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { mt: 1, borderRadius: 2, boxShadow: 6 } } }}
      >
        <ColorPickerContent
          color={fillColor}
          onColorChange={handleColorChange}
          onClose={() => setAnchorEl(null)}
          disabled={colorDisabled}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              ...(opacityDisabled ? disabledSx : {}),
            }}
          >
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ minWidth: 52 }}
            >
              Opacité
            </Typography>
            <Slider
              size="small"
              value={opacityPct}
              min={0}
              max={100}
              onChange={(e, v) => handleOpacityChange(v)}
              sx={{ flex: 1, color: "primary.main" }}
            />
            <Typography
              variant="caption"
              sx={{ fontWeight: "bold", minWidth: 34, textAlign: "right" }}
            >
              {opacityPct}%
            </Typography>
          </Box>
        </ColorPickerContent>
      </Popover>
    </WhiteSectionGeneric>
  );
}
