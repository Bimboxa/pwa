import { useState } from "react";

import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  LinearProgress,
  Typography,
} from "@mui/material";

import FieldPromptIaResultJson from "Features/promptIa/components/FieldPromptIaResultJson";

/*
 * Result side of the « Prompt IA » tool of the SCOPE module: the answer of
 * the AI chat (JSON pasted, or a .json / zip dropped), its summary, then the
 * import into the Krto. `output` = useImportPromptIaScopeOutput.
 */
export default function SectionPromptIaScopeResult({ output, scopeLabel }) {
  // strings

  const placeholderS = '{"version":"1.0","scopes":[…]}';
  const readS = "Lire le JSON";
  const importS = `Importer dans le ${scopeLabel}`;
  const doneS = "Import terminé";
  const warningsS = "Avertissements";

  // state

  const [text, setText] = useState("");
  const [file, setFile] = useState(null);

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

  function handleRead() {
    output.read(text);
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
      <FieldPromptIaResultJson
        value={text}
        onChange={handleTextChange}
        file={file}
        onFile={handleFile}
        placeholder={placeholderS}
        disabled={busy}
      />

      {!file && !prepared && (
        <Box>
          <Button
            size="small"
            variant="outlined"
            onClick={handleRead}
            disabled={busy || !text.trim()}
          >
            {readS}
          </Button>
        </Box>
      )}

      {output.reading && <LinearProgress />}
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
