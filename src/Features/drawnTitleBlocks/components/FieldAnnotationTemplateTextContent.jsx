import { Box, MenuItem, Select, Typography } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import SelectReferential from "./SelectReferential";

import {
  TEXT_CONTENT_TYPES,
  TEXT_CONTENT_REFERENTIAL,
  getTextContentType,
} from "../constants/titleBlockContent";

const rowSx = { display: "flex", alignItems: "center", gap: 1 };
const selectSx = { minWidth: 170, fontSize: 13 };

// « Contenu » of a text annotation template (FREE_TEXT): what a drawn title
// block prints in place of the text — a field filled in for each document
// (« Libre », default), a computed value (page, date…) or a referential of
// the organisation / project / user.
export default function FieldAnnotationTemplateTextContent({
  annotationTemplate,
  onChange,
}) {
  // strings

  const labelS = "Contenu";
  const referentialS = "Référentiel";
  const helperS =
    "Utilisé par les cartouches : valeur affichée à la place du texte.";

  // helpers

  const contentType = getTextContentType(annotationTemplate?.textContentType);
  const contentKey = annotationTemplate?.textContentKey ?? "";
  const isReferential = contentType === TEXT_CONTENT_REFERENTIAL;

  // handlers

  function handleTypeChange(e) {
    onChange({ ...annotationTemplate, textContentType: e.target.value });
  }

  function handleKeyChange(textContentKey) {
    onChange({ ...annotationTemplate, textContentKey });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={rowSx}>
        <Typography variant="body2" sx={{ flex: 1 }}>
          {labelS}
        </Typography>
        <Select
          size="small"
          value={contentType}
          onChange={handleTypeChange}
          sx={selectSx}
        >
          {TEXT_CONTENT_TYPES.map((type) => (
            <MenuItem key={type.key} value={type.key}>
              {type.label}
            </MenuItem>
          ))}
        </Select>
      </Box>

      {isReferential && (
        <Box sx={{ ...rowSx, mt: 1 }}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {referentialS}
          </Typography>
          <SelectReferential
            value={contentKey}
            onChange={handleKeyChange}
            sx={selectSx}
          />
        </Box>
      )}

      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mt: 0.5 }}
      >
        {helperS}
      </Typography>
    </WhiteSectionGeneric>
  );
}
