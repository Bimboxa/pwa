import { useEffect, useState } from "react";

import {
  Box,
  Button,
  InputBase,
  MenuItem,
  Select,
  Typography,
} from "@mui/material";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import SelectReferential from "./SelectReferential";

import {
  TEXT_CONTENT_FIXED,
  TEXT_CONTENT_FREE,
  TEXT_CONTENT_REFERENTIAL,
  TEXT_CONTENT_TYPES,
  getTextContentType,
} from "../constants/titleBlockContent";

const rowSx = { display: "flex", alignItems: "center", gap: 1 };
const selectSx = { minWidth: 170, fontSize: 13 };
const inputSx = {
  width: 170,
  fontSize: 13,
  px: 1,
  border: (theme) => `1px solid ${theme.palette.divider}`,
  borderRadius: 1,
};

// « Contenu » of ONE text annotation (FREE_TEXT, with or without template):
// what a drawn title block prints in place of the text. Without own value the
// annotation follows its template (« Contenu » of the template), a text
// without template being fixed. See getAnnotationTextContent.
export default function FieldAnnotationTextContentType({ annotation }) {
  // strings

  const labelS = "Contenu";
  const fixedS = "Texte fixe";
  const referentialS = "Référentiel";
  const fieldNameS = "Nom du champ";
  const fromTemplateS = "Repris du gabarit.";
  const resetS = "Reprendre le gabarit";
  const helperS =
    "Utilisé par les cartouches : valeur affichée à la place du texte.";

  // data

  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const template = annotation?.annotationTemplate;
  const ownType = annotation?.textContentType;
  const isOwn = Boolean(ownType);
  const contentType =
    ownType === TEXT_CONTENT_FIXED
      ? TEXT_CONTENT_FIXED
      : isOwn
        ? getTextContentType(ownType)
        : template
          ? getTextContentType(template.textContentType)
          : TEXT_CONTENT_FIXED;
  const contentKey =
    (isOwn ? annotation?.textContentKey : template?.textContentKey) ?? "";
  const fieldName = annotation?.textContentLabel ?? "";
  const fieldNamePlaceholder = template?.label?.trim() || "Texte";

  // state

  const [fieldNameDraft, setFieldNameDraft] = useState(fieldName);
  useEffect(() => {
    setFieldNameDraft(fieldName);
  }, [fieldName, annotation?.id]);

  // handlers

  function patch(changes) {
    if (!annotation?.id) return;
    updateAnnotation({ id: annotation.id, ...changes });
  }

  function handleTypeChange(e) {
    patch({ textContentType: e.target.value, textContentKey: contentKey });
  }

  function handleKeyChange(key) {
    // an inherited content becomes the annotation's own
    patch({ textContentType: contentType, textContentKey: key });
  }

  function commitFieldName() {
    const next = fieldNameDraft.trim();
    if (next === fieldName) return;
    patch({ textContentLabel: next || null });
  }

  function handleReset() {
    patch({ textContentType: null, textContentKey: null });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={rowSx}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {labelS}
        </Typography>
        <Select
          size="small"
          value={contentType}
          onChange={handleTypeChange}
          sx={selectSx}
        >
          <MenuItem value={TEXT_CONTENT_FIXED}>{fixedS}</MenuItem>
          {TEXT_CONTENT_TYPES.map((type) => (
            <MenuItem key={type.key} value={type.key}>
              {type.label}
            </MenuItem>
          ))}
        </Select>
      </Box>

      {contentType === TEXT_CONTENT_REFERENTIAL && (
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

      {contentType === TEXT_CONTENT_FREE && (
        <Box sx={{ ...rowSx, mt: 1 }}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {fieldNameS}
          </Typography>
          <InputBase
            value={fieldNameDraft}
            placeholder={fieldNamePlaceholder}
            onChange={(e) => setFieldNameDraft(e.target.value)}
            onBlur={commitFieldName}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") e.target.blur();
            }}
            inputProps={{ "aria-label": fieldNameS }}
            sx={inputSx}
          />
        </Box>
      )}

      <Box sx={{ ...rowSx, mt: 0.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
          {helperS}
          {template && !isOwn ? ` ${fromTemplateS}` : ""}
        </Typography>
        {template && isOwn && (
          <Button
            size="small"
            onClick={handleReset}
            sx={{ textTransform: "none", flexShrink: 0 }}
          >
            {resetS}
          </Button>
        )}
      </Box>
    </WhiteSectionGeneric>
  );
}
