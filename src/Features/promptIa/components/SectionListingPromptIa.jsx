import PropTypes from "prop-types";
import { TextField, Typography } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import { PROMPT_IA_INSTRUCTIONS_MAX_LENGTH } from "../utils/promptIaProcedure";

/**
 * « Consignes IA » section of the listing properties: the free instructions
 * handed to the AI (listing.promptIaInstructions), which pre-fill the context
 * of both modes of the "Détection auto" dialog (DialogAutoDetection).
 *
 * `onChange(updates)` persists the partial listing updates.
 */
export default function SectionListingPromptIa({ listing, onChange }) {
  // strings

  const titleS = "Consignes IA";
  const hintS =
    "Pré-remplissent le contexte de la « Détection auto » de la liste (mode auto et Prompt IA).";
  const instructionsS = "Consignes";
  const placeholderS =
    "Consignes transmises à l'IA. Exemple : ne traiter que la zone nord du plan…";

  // render

  return (
    <WhiteSectionGeneric>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", fontWeight: 600 }}
      >
        {titleS}
      </Typography>
      <Typography
        variant="caption"
        sx={{ display: "block", color: "text.secondary" }}
      >
        {hintS}
      </Typography>
      <TextField
        // per-listing instance: the uncontrolled value follows the listing
        key={`prompt-ia-${listing.id}`}
        size="small"
        label={instructionsS}
        placeholder={placeholderS}
        multiline
        minRows={3}
        fullWidth
        defaultValue={listing.promptIaInstructions ?? ""}
        onBlur={(e) =>
          onChange({ promptIaInstructions: e.target.value.trim() || null })
        }
        slotProps={{
          htmlInput: { maxLength: PROMPT_IA_INSTRUCTIONS_MAX_LENGTH },
        }}
        sx={{
          mt: 1.5,
          // same size as the panel's other fields (FieldTextV2: body2)
          "& .MuiInputBase-input, & .MuiInputLabel-root": {
            fontSize: (theme) => theme.typography.body2.fontSize,
          },
        }}
      />
    </WhiteSectionGeneric>
  );
}

SectionListingPromptIa.propTypes = {
  listing: PropTypes.shape({
    id: PropTypes.string.isRequired,
    promptIaInstructions: PropTypes.string,
  }).isRequired,
  onChange: PropTypes.func.isRequired,
};
