import { useState } from "react";

import { Box, Popover, Typography } from "@mui/material";

import ColorPickerContent from "Features/colors/components/ColorPickerContent";
import InputNumberOnBlur from "Features/annotations/components/InputNumberOnBlur";

import { DEFAULT_BORDER_WIDTH_PX } from "Features/annotations/utils/getAnnotationBorderConfig";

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

// Colour + width (px) of a "Bordure" — shared by the template form
// (FieldAnnotationTemplateBorder) and the annotation panel
// (FieldAnnotationBorder). `onChange` receives the changed keys only.
export default function FieldsBorder({ config, onChange, disabled = false }) {
  // strings

  const colorS = "Couleur";
  const widthS = "Épaisseur";

  // state

  const [anchorEl, setAnchorEl] = useState(null);

  // handlers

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
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        ...(disabled && { opacity: 0.5, pointerEvents: "none" }),
      }}
    >
      <Typography variant="body2" sx={{ flex: 1 }}>
        {colorS}
      </Typography>
      <Box
        role="button"
        onClick={(e) => setAnchorEl(e.currentTarget)}
        sx={{
          width: 28,
          height: 28,
          borderRadius: 1,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: config.color,
          cursor: "pointer",
        }}
      />
      <Typography variant="body2">{widthS}</Typography>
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
        />
      </Popover>
    </Box>
  );
}
