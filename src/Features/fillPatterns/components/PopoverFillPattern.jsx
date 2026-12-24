import { useRef, useState } from "react";

import {
  Box,
  Button,
  ButtonBase,
  IconButton,
  Popover,
  TextField,
  Typography,
} from "@mui/material";
import {
  Close as CloseIcon,
  UploadFile as UploadIcon,
} from "@mui/icons-material";

import BUILT_IN_FILL_PATTERNS from "../data/builtInFillPatterns";
import { DEFAULT_FILL_PATTERN_SCALE } from "../constants/fillPatternConstants";
import useImportedFillPatterns from "../hooks/useImportedFillPatterns";
import {
  addImportedFillPatterns,
  removeImportedFillPattern,
} from "../services/fillPatternsLibrary";
import parsePatFile from "../utils/parsePatFile";

import FillPatternSwatch from "./FillPatternSwatch";

const SWATCH_SIZE = 52;

// Pattern ("motif") picker of the fill editor: built-in patterns, the ones
// imported on this device (.pat files), and the scale of the pattern.
//
//   value: { fillPattern, fillPatternScale }
//   onChange({ fillPattern, fillPatternScale })
export default function PopoverFillPattern({
  open,
  anchorEl,
  onClose,
  value,
  onChange,
  color,
}) {
  // strings

  const title = "Motif";
  const importLabel = "Importer un fichier .pat";
  const importedTitle = "Motifs importés";
  const scaleLabel = "Échelle";
  const scaleHelper =
    "1 = taille du motif en mm sur la feuille. Fichier .pat en pouces : 25,4.";
  const emptyFileMessage = "Aucun motif lisible dans ce fichier.";

  // data

  const importedPatterns = useImportedFillPatterns();
  const inputRef = useRef(null);

  // state

  const [message, setMessage] = useState(null);

  // helpers

  const fillPattern = value?.fillPattern ?? null;
  const scale = value?.fillPatternScale ?? DEFAULT_FILL_PATTERN_SCALE;
  const selectedKey = fillPattern?.key;

  // A pattern carried by the template but unknown on this device (other
  // device, shared library): shown with the imported ones.
  const isKnown =
    !fillPattern ||
    BUILT_IN_FILL_PATTERNS.some((p) => p.key === selectedKey) ||
    importedPatterns.some((p) => p.key === selectedKey);
  const otherPatterns = isKnown
    ? importedPatterns
    : [fillPattern, ...importedPatterns];

  // handlers

  function handleSelect(pattern) {
    onChange({ fillPattern: pattern, fillPatternScale: scale });
  }

  function handleScaleChange(event) {
    const next = Number(String(event.target.value).replace(",", "."));
    if (!(next > 0)) return;
    onChange({ fillPattern, fillPatternScale: next });
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const patterns = parsePatFile(await file.text());
    if (!patterns.length) {
      setMessage(emptyFileMessage);
      return;
    }
    addImportedFillPatterns(patterns);
    setMessage(
      patterns.length === 1
        ? "1 motif importé."
        : `${patterns.length} motifs importés.`
    );
    if (patterns.length === 1) handleSelect(patterns[0]);
  }

  // render

  const renderPattern = (pattern, removable) => {
    const selected = pattern.key === selectedKey;
    return (
      <Box key={pattern.key} sx={{ position: "relative", width: SWATCH_SIZE }}>
        <ButtonBase
          onClick={() => handleSelect(pattern)}
          title={pattern.description || pattern.name}
          sx={{
            display: "flex",
            flexDirection: "column",
            width: 1,
            borderRadius: 1,
          }}
        >
          <FillPatternSwatch
            fillPattern={pattern}
            size={SWATCH_SIZE}
            color={color}
            sx={{
              borderRadius: 1,
              border: "2px solid",
              borderColor: selected ? "primary.main" : "divider",
            }}
          />
          <Typography
            variant="caption"
            noWrap
            sx={{
              width: 1,
              fontSize: 10,
              textAlign: "center",
              fontWeight: selected ? "bold" : "normal",
            }}
          >
            {pattern.name}
          </Typography>
        </ButtonBase>
        {removable && (
          <IconButton
            size="small"
            title="Retirer de la liste"
            onClick={() => removeImportedFillPattern(pattern.key)}
            sx={{
              position: "absolute",
              top: -6,
              right: -6,
              p: 0.25,
              bgcolor: "background.paper",
              boxShadow: 1,
              "&:hover": { bgcolor: "background.paper" },
            }}
          >
            <CloseIcon sx={{ fontSize: 12 }} />
          </IconButton>
        )}
      </Box>
    );
  };

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
      slotProps={{ paper: { sx: { mt: 1, borderRadius: 2, boxShadow: 6 } } }}
    >
      <Box
        sx={{
          p: 1.5,
          width: 4 * SWATCH_SIZE + 3 * 8 + 24,
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {title}
        </Typography>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          {BUILT_IN_FILL_PATTERNS.map((pattern) =>
            renderPattern(pattern, false)
          )}
        </Box>

        {otherPatterns.length > 0 && (
          <>
            <Typography variant="caption" color="text.secondary">
              {importedTitle}
            </Typography>
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                gap: 1,
                maxHeight: 220,
                overflowY: "auto",
                pt: 0.75,
                pr: 0.75,
              }}
            >
              {otherPatterns.map((pattern) =>
                renderPattern(
                  pattern,
                  importedPatterns.some((p) => p.key === pattern.key)
                )
              )}
            </Box>
          </>
        )}

        <TextField
          key={scale}
          size="small"
          label={scaleLabel}
          defaultValue={scale}
          onBlur={handleScaleChange}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.target.blur();
          }}
          helperText={scaleHelper}
          slotProps={{ htmlInput: { inputMode: "decimal" } }}
        />

        <Button
          size="small"
          variant="outlined"
          startIcon={<UploadIcon />}
          onClick={() => inputRef.current?.click()}
        >
          {importLabel}
        </Button>
        {message && (
          <Typography variant="caption" color="text.secondary">
            {message}
          </Typography>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".pat,text/plain"
          hidden
          onChange={handleFileChange}
        />
      </Box>
    </Popover>
  );
}
