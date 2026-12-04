import { useState } from "react";

import {
  Box,
  Typography,
  Popover,
  ButtonBase,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  Block as NoneIcon,
  HorizontalRule as SolidLineIcon,
  LineStyle as DashedLineIcon,
} from "@mui/icons-material";

import ColorPickerContent from "Features/colors/components/ColorPickerContent";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import InputNumberOnBlur from "Features/annotations/components/InputNumberOnBlur";

import { DEFAULT_BORDER_WIDTH_PX } from "Features/annotations/utils/getAnnotationBorderConfig";

const NONE = "NONE";

const BORDER_TYPES = [
  { value: NONE, title: "Aucune", Icon: NoneIcon },
  { value: "SOLID", title: "Trait plein", Icon: SolidLineIcon },
  { value: "DASHED", title: "Pointillés", Icon: DashedLineIcon },
];

const numberInputSx = {
  width: 64,
  border: "1px solid",
  borderColor: "divider",
  borderRadius: 1,
  px: 1,
  height: 28,
  fontSize: "0.8rem",
  "& input": { textAlign: "center", p: 0 },
};

// Compact single-line "Bordure" editor, same layout as the "Contour" row
// (FieldStrokeCompact): the line style toggle (none / solid / dashed) drives
// `enabled` + `type`, the colour·width swatch opens the colour popover (palette
// + width in screen px) and is greyed while the border is off. Shared by the
// template form (FieldAnnotationTemplateBorder) and the annotation panel
// (FieldAnnotationBorder).
//
//   config: { enabled, type, color, width } (getAnnotationBorderConfig)
//   onChange(changes)  — the changed keys only
//   disabled           — whole row read-only (locked by the template)
//   endAction          — trailing node (padlock, reset…)
export default function FieldBorderCompact({
  config,
  onChange,
  disabled = false,
  endAction,
}) {
  // strings

  const titleS = "Bordure";
  const widthS = "Épaisseur";

  // state

  const [anchorEl, setAnchorEl] = useState(null);

  // helpers

  const typeValue = config.enabled ? config.type : NONE;
  const swatchDisabled = disabled || !config.enabled;

  // handlers

  function handleTypeChange(e, newType) {
    if (newType === null) return;
    if (newType === NONE) onChange({ enabled: false });
    else onChange({ enabled: true, type: newType });
  }

  function handleWidthChange(raw) {
    const parsed = raw === "" ? DEFAULT_BORDER_WIDTH_PX : Number(raw);
    onChange({
      width:
        Number.isFinite(parsed) && parsed > 0
          ? parsed
          : DEFAULT_BORDER_WIDTH_PX,
    });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {titleS}
        </Typography>

        <ToggleButtonGroup
          value={typeValue}
          exclusive
          onChange={handleTypeChange}
          size="small"
          disabled={disabled}
          sx={{
            flexShrink: 0,
            bgcolor: "action.hover",
            "& .MuiToggleButton-root": {
              border: "none",
              borderRadius: 1.5,
              px: 1,
              py: 0.5,
            },
          }}
        >
          {BORDER_TYPES.map(({ value, title, Icon }) => (
            <ToggleButton key={value} value={value} title={title}>
              <Icon fontSize="small" />
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        {/* colour + width swatch → colour popover; greyed when no border */}
        <ButtonBase
          onClick={(e) => setAnchorEl(e.currentTarget)}
          disabled={swatchDisabled}
          title="Couleur et épaisseur"
          sx={{
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            height: 30,
            pl: 0.5,
            pr: 1,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1.5,
            ...(swatchDisabled && { opacity: 0.4 }),
          }}
        >
          <Box
            sx={{
              width: 20,
              height: 20,
              borderRadius: 1,
              bgcolor: config.color,
              boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)",
            }}
          />
          <Typography
            variant="caption"
            sx={{
              fontWeight: "bold",
              color: "text.secondary",
              whiteSpace: "nowrap",
            }}
          >
            {config.width}px
          </Typography>
        </ButtonBase>

        {endAction}
      </Box>

      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { mt: 1, borderRadius: 2, boxShadow: 6 } } }}
      >
        <ColorPickerContent
          color={config.color}
          onColorChange={(color) => onChange({ color })}
          onClose={() => setAnchorEl(null)}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ flex: 1 }}
            >
              {widthS}
            </Typography>
            <InputNumberOnBlur
              value={config.width ?? ""}
              onCommit={handleWidthChange}
              inputProps={{ min: 0.5, step: 0.5 }}
              endAdornment={
                <Typography variant="caption" color="text.secondary">
                  px
                </Typography>
              }
              sx={numberInputSx}
            />
          </Box>
        </ColorPickerContent>
      </Popover>
    </WhiteSectionGeneric>
  );
}
