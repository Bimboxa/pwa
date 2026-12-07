import { Box, Typography, Switch } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";
import FieldTextV2 from "Features/form/components/FieldTextV2";

import InputNumberOnBlur from "./InputNumberOnBlur";

import { numberInputSx } from "../constants/fieldSx";
import { formatAutoNumberLabel } from "../utils/getNextAutoNumberLabel";

const MAX_DIGITS = 9;

// "Nommage des annotations" card: default name of the annotations created
// from the template, built as prefix + number (optionally zero-padded). When
// on, it wins over the listing's "Numérotation automatique" option. Stored on
// the template with the same fields as the listing option
// (autoNumberAnnotations / autoNumberPrefix / autoNumberPadStart).
export default function FieldAnnotationTemplateNaming({
  annotationTemplate,
  onChange,
}) {
  // strings

  const titleS = "Nommage des annotations";
  const enabledS = "Numérotation automatique";
  const hintS =
    "Nom par défaut des annotations créées : préfixe + numéro. Sinon, le libellé du gabarit est utilisé.";
  const prefixS = "Préfixe";
  const prefixPlaceholderS = "Ex. P";
  const digitsS = "Nombre de chiffres";
  const previewS = "Aperçu";

  // data

  const enabled = Boolean(annotationTemplate?.autoNumberAnnotations);
  const prefix = annotationTemplate?.autoNumberPrefix ?? "";
  const padStart = Number(annotationTemplate?.autoNumberPadStart) || 0;

  // helpers

  const preview = [1, 2]
    .map((n) => formatAutoNumberLabel(annotationTemplate, n))
    .join(", ");

  // handlers

  function handleEnabledChange(e) {
    onChange({
      ...annotationTemplate,
      autoNumberAnnotations: e.target.checked,
    });
  }

  function handlePrefixChange(value) {
    onChange({ ...annotationTemplate, autoNumberPrefix: value || null });
  }

  function handleDigitsCommit(raw) {
    const n = Math.min(parseInt(raw, 10), MAX_DIGITS);
    onChange({
      ...annotationTemplate,
      autoNumberPadStart: Number.isFinite(n) && n > 1 ? n : null,
    });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <WhiteSectionTitle>{titleS}</WhiteSectionTitle>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
            {enabledS}
          </Typography>
          <Switch
            size="small"
            checked={enabled}
            onChange={handleEnabledChange}
          />
        </Box>

        {!enabled && (
          <Typography variant="caption" color="text.secondary">
            {hintS}
          </Typography>
        )}

        {enabled && (
          <>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
                {prefixS}
              </Typography>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <FieldTextV2
                  value={prefix}
                  onChange={handlePrefixChange}
                  options={{
                    fullWidth: true,
                    placeholder: prefixPlaceholderS,
                    changeOnBlur: true,
                  }}
                />
              </Box>
            </Box>

            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Typography variant="body2" noWrap>
                {digitsS}
              </Typography>
              <InputNumberOnBlur
                value={padStart > 1 ? padStart : 1}
                onCommit={handleDigitsCommit}
                inputProps={{ min: 1, max: MAX_DIGITS, step: 1 }}
                sx={numberInputSx}
              />
            </Box>

            <Typography variant="caption" color="text.secondary">
              {`${previewS} : ${preview}…`}
            </Typography>
          </>
        )}
      </Box>
    </WhiteSectionGeneric>
  );
}
