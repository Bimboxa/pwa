import { useEffect, useRef, useState } from "react";

import {
  Alert,
  Box,
  Button,
  Chip,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  LinearProgress,
  Typography,
} from "@mui/material";

import FieldPromptIaScopeResult from "./FieldPromptIaScopeResult";

// pause after the last keystroke before the pasted text is read
const READ_DELAY_MS = 400;

/*
 * Result side of the « Prompt IA » tool of the SCOPE module: the answer of
 * the AI chat (JSON pasted, or a .json / zip dropped), read at once into its
 * summary, then the import into the Krto. `output` = useImportPromptIaScopeOutput.
 */
export default function SectionPromptIaScopeResult({ output, scopeLabel }) {
  // strings

  const placeholderS =
    "Collez le JSON renvoyé par l'IA, ou glissez-déposez son zip.";
  const importS = `Importer dans le ${scopeLabel}`;
  const doneS = "Import terminé";
  const warningsS = "Avertissements";
  const optionsS = "Options d'import";
  const emptyCount = output.baseMapsWithoutAnnotationsCount;
  const skipEmptyS = "Ne pas créer les fonds de plan sans annotations";
  const skipEmptyHintS = `${emptyCount} fond${emptyCount > 1 ? "s" : ""} de plan sur ${output.baseMapsCount} ${emptyCount > 1 ? "ne portent" : "ne porte"} aucune annotation.`;

  // state

  const [text, setText] = useState("");
  const [file, setFile] = useState(null);

  // the text is read on its own, shortly after it stops changing
  const readRef = useRef(output.read);
  readRef.current = output.read;
  useEffect(() => {
    if (!text.trim()) return undefined;
    const timeout = setTimeout(() => readRef.current(text), READ_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [text]);

  // helpers

  const busy = output.reading || output.running;
  const { prepared, result, progress } = output;
  const percent =
    progress.total > 0 ? (100 * progress.done) / progress.total : 0;
  const counts = result?.counts;
  const doneChips = counts
    ? [
        counts.baseMaps > 0 && `${counts.baseMaps} fond(s) de plan`,
        `${counts.listings} liste(s)`,
        `${counts.templates} modèle(s)`,
        `${counts.annotations} annotation(s)`,
        counts.skipped > 0 && `${counts.skipped} annotation(s) écartée(s)`,
        counts.businessObjects > 0 && `${counts.businessObjects} article(s)`,
        counts.issues > 0 && `${counts.issues} point(s) d'attention`,
      ].filter(Boolean)
    : [];
  const warnings = prepared?.warnings ?? result?.errors ?? [];

  // handlers

  function handleTextChange(value) {
    setText(value);
    output.reset();
  }

  function handleFile(next) {
    setFile(next);
    output.reset();
    if (next) output.read(next);
  }

  async function handleImport() {
    const summary = await output.run();
    if (summary) {
      setText("");
      setFile(null);
    }
  }

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <FieldPromptIaScopeResult
        value={text}
        onChange={handleTextChange}
        file={file}
        onFile={handleFile}
        placeholder={placeholderS}
        loading={output.reading}
        disabled={output.running}
      />

      {Boolean(output.error) && <Alert severity="error">{output.error}</Alert>}

      {(prepared || result) && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
          {(prepared?.chips ?? doneChips).map((chip) => (
            <Chip key={chip} size="small" label={chip} />
          ))}
        </Box>
      )}

      {warnings.length > 0 && (
        <Alert severity="warning">
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {`${warningsS} (${warnings.length})`}
          </Typography>
          {warnings.slice(0, 8).map((warning) => (
            <Typography key={warning} variant="caption" component="div">
              {warning}
            </Typography>
          ))}
          {warnings.length > 8 && (
            <Typography variant="caption" component="div">
              …
            </Typography>
          )}
        </Alert>
      )}

      {prepared && emptyCount > 0 && (
        <Box sx={{ display: "flex", flexDirection: "column" }}>
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {optionsS}
          </Typography>
          <FormControlLabel
            sx={{ alignItems: "flex-start", mr: 0, mt: 0.5 }}
            control={
              <Checkbox
                size="small"
                sx={{ py: 0.25 }}
                checked={output.options.skipBaseMapsWithoutAnnotations}
                onChange={(e) =>
                  output.setOption(
                    "skipBaseMapsWithoutAnnotations",
                    e.target.checked
                  )
                }
                disabled={busy}
              />
            }
            label={
              <Box>
                <Typography variant="body2">{skipEmptyS}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {skipEmptyHintS}
                </Typography>
              </Box>
            }
          />
        </Box>
      )}

      {prepared && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
          <Box>
            <Button
              variant="contained"
              color="secondary"
              onClick={handleImport}
              disabled={busy}
              startIcon={
                output.running ? (
                  <CircularProgress size={14} color="inherit" />
                ) : null
              }
            >
              {importS}
            </Button>
          </Box>
          {output.running && (
            <>
              <LinearProgress variant="determinate" value={percent} />
              <Typography variant="caption" color="text.secondary" noWrap>
                {progress.step}
              </Typography>
            </>
          )}
        </Box>
      )}

      {result && !prepared && (
        <Typography variant="caption" color="success.main">
          {doneS}
        </Typography>
      )}
    </Box>
  );
}
