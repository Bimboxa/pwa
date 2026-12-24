import {
  Box,
  Typography,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import { toggleGroupSx } from "Features/annotations/constants/fieldSx";

import {
  DEFAULT_POINTER_STYLE,
  POINTER_STYLE_OPTIONS,
} from "../constants/nomenclatureConstants";

// strings

const titleS = "Pointeur";
const hintS =
  "Le numéro est celui de la ligne de la nomenclature : modifiez-le dans le tableau.";

// Per-annotation card of a nomenclature item (properties panel): the style
// of its pointer — arrow or dot.
export default function FieldAnnotationNomenclatureItem({ annotation }) {
  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const pointerStyle = annotation?.pointerStyle ?? DEFAULT_POINTER_STYLE;

  // handlers

  async function handleChange(e, next) {
    if (next === null || !annotation?.id) return;
    await updateAnnotation({ id: annotation.id, pointerStyle: next });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ width: 1, display: "flex", flexDirection: "column", gap: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
            {titleS}
          </Typography>
          <ToggleButtonGroup
            value={pointerStyle}
            exclusive
            onChange={handleChange}
            size="small"
            sx={toggleGroupSx}
          >
            {POINTER_STYLE_OPTIONS.map((option) => (
              <ToggleButton key={option.key} value={option.key}>
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        <Typography variant="caption" color="text.secondary">
          {hintS}
        </Typography>
      </Box>
    </WhiteSectionGeneric>
  );
}
