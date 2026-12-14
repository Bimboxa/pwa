import {
  Box,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import LegendFillSwatch from "./LegendFillSwatch";

import {
  LEGEND_FILL_TYPES,
  normalizeLegendFillType,
} from "../constants/legendFillTypes";

// One-line picker of a legend texture (plain, hatches, grids of marks),
// previewed in `color`.
export default function FieldLegendFillType({
  value,
  onChange,
  color,
  label = "Texture",
}) {
  // data

  const fillType = normalizeLegendFillType(value);

  // handlers

  function handleChange(_e, next) {
    if (next !== null && next !== fillType) onChange(next);
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {label}
        </Typography>
        <ToggleButtonGroup
          value={fillType}
          exclusive
          onChange={handleChange}
          size="small"
          sx={{
            bgcolor: "action.hover",
            "& .MuiToggleButton-root": {
              border: "none",
              borderRadius: 1.5,
              px: 0.75,
              py: 0.75,
            },
          }}
        >
          {LEGEND_FILL_TYPES.map((type) => (
            <ToggleButton
              key={type.value}
              value={type.value}
              title={type.title}
            >
              <LegendFillSwatch
                color={color}
                fillType={type.value}
                size={18}
                tile={6}
              />
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
    </WhiteSectionGeneric>
  );
}
