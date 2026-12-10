import { useEffect, useState } from "react";

import { TextField } from "@mui/material";

import { normalizeQtyFormula, parseQtyFormula } from "../utils/qtyFormula";

// Editable quantity formula (template cards of the "Quantités" tab, tag
// cards of "Configuration par tag"): committed on blur / Enter, validated
// with parseQtyFormula, Escape restores the saved text.
// value: the custom formula ("" / null = none); defaultFormula: shown when
// there is no custom one. onChange(text): text "" = back to the default.
export default function FieldQtyFormula({
  value,
  defaultFormula,
  onChange,
  sx,
}) {
  // strings

  const formulaS = "Formule";
  const helperS =
    "S = surface, S_VPP = surface vide pour plein (ouvertures, trous, soustractions et morceaux supprimés non déduits), L = longueur, U = unité, H = hauteur (par annotation). Un nombre seul = quantité saisie pour le gabarit.";

  // data

  const formula = value || defaultFormula || "";

  // state

  const [text, setText] = useState(formula);
  const [error, setError] = useState(null);

  useEffect(() => {
    setText(formula);
    setError(null);
  }, [formula]);

  // handlers

  function handleBlur() {
    const next = text.trim();
    // emptied: back to the default formula
    if (!next) {
      setError(null);
      if (value) onChange("");
      else setText(formula);
      return;
    }
    if (normalizeQtyFormula(next) === normalizeQtyFormula(formula)) {
      setError(null);
      setText(formula);
      return;
    }
    const parsed = parseQtyFormula(next);
    if (!parsed.isValid) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onChange(next);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") e.target.blur();
    if (e.key === "Escape") {
      setText(formula);
      setError(null);
    }
  }

  // render

  return (
    <TextField
      fullWidth
      size="small"
      label={formulaS}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      error={Boolean(error)}
      helperText={error ?? helperS}
      sx={sx}
      slotProps={{
        htmlInput: {
          spellCheck: false,
          autoComplete: "off",
          sx: { fontFamily: "monospace", fontSize: 13 },
        },
      }}
    />
  );
}
