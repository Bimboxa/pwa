import { useMemo } from "react";

import { Autocomplete, Box, TextField, Typography } from "@mui/material";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";

import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";

import { getBrushHostTemplateIds } from "../utils/isBrushHostCandidate";

// Advanced setting of a surface / line template: the templates of the ONLY
// annotations its 2D brush (« Partie » mode, see ../README.md) may paint.
// Empty = any polygon, the topmost one under the cursor. Stored on the
// template as `brushHostTemplateIds`.
export default function FieldAnnotationTemplateBrushHosts({
  annotationTemplate,
  onChange,
}) {
  // strings

  const titleS = "Hôtes du pinceau";
  const hintS =
    "Gabarits des seules annotations que le pinceau « Partie » de ce gabarit peut peindre. Vide : l'annotation sous la souris, quelle qu'elle soit.";
  const placeholderS = "Toutes les surfaces";
  const noOptionsS = "Aucun gabarit de surface";

  // data

  const annotationTemplates = useAnnotationTemplates({ sortByLabel: true });

  // helpers

  const options = useMemo(
    () =>
      (annotationTemplates ?? []).filter(
        (template) =>
          template.id !== annotationTemplate?.id &&
          resolveDrawingShape(template) === "POLYGON"
      ),
    [annotationTemplates, annotationTemplate?.id]
  );
  const selectedIds = getBrushHostTemplateIds(annotationTemplate);
  const value = options.filter((template) => selectedIds.includes(template.id));

  // handlers

  function handleChange(e, templates) {
    onChange({
      ...annotationTemplate,
      brushHostTemplateIds: templates.map((template) => template.id),
    });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <WhiteSectionTitle>{titleS}</WhiteSectionTitle>
        <Typography variant="caption" color="text.secondary">
          {hintS}
        </Typography>
        <Autocomplete
          multiple
          size="small"
          options={options}
          value={value}
          onChange={handleChange}
          getOptionLabel={(template) => template.label ?? ""}
          isOptionEqualToValue={(option, selected) => option.id === selected.id}
          noOptionsText={noOptionsS}
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder={value.length ? "" : placeholderS}
            />
          )}
        />
      </Box>
    </WhiteSectionGeneric>
  );
}
