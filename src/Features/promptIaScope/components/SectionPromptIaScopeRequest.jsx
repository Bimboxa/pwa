import {
  Alert,
  Box,
  Checkbox,
  FormControlLabel,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import FieldPromptIaContext from "Features/promptIa/components/FieldPromptIaContext";
import ListPromptIaFiles from "Features/promptIa/components/ListPromptIaFiles";
import SectionPromptIaZipDownload from "Features/promptIa/components/SectionPromptIaZipDownload";

const titleSx = { fontWeight: 600 };

/*
 * Request side of the « Prompt IA » tool of the SCOPE module: what to ask
 * (description, attached files, kinds of listings, answer format) and the
 * zip handed to the AI chat. `input` = usePromptIaProjectInput.
 *
 * `empty`: the Krto has no base map — the plans are dropped with the other
 * files and the AI can only answer with a zip (it brings the plans back).
 */
export default function SectionPromptIaScopeRequest({
  input,
  empty = false,
  baseMapsCount,
  zooms,
  onZoomsChange,
  kinds,
  selectedKindKeys,
  onToggleKind,
  format,
  onFormatChange,
  disabled = false,
}) {
  // strings

  const contextS = "1 · Contexte";
  const placeholderS = empty
    ? "Ex. : créer les fonds de plan, repérer les surfaces d'étanchéité et les relevés, puis reprendre tous les articles de la DPGF jointe."
    : "Ex. : repérer les surfaces d'étanchéité et les relevés, puis reprendre tous les articles de la DPGF jointe.";
  const hintS = empty
    ? "Glissez-déposez les plans (PDF), la DPGF, le CCTP, des notes…"
    : "Glissez-déposez la DPGF, le CCTP, des notes…";
  const baseMapsS = empty
    ? "Krto sans fond de plan : déposez vos plans ci-dessus, l'IA crée les fonds de plan."
    : `${baseMapsCount} fond${baseMapsCount > 1 ? "s" : ""} de plan joint${baseMapsCount > 1 ? "s" : ""} (dossiers actifs), en PNG et page PDF.`;
  const noFileS = "Déposez au moins un plan.";
  const inactiveS = "Module inactif : activé à l'import.";
  const zoomsS = "Zooms haute définition";
  const zoomsHintS =
    "Découpes agrandies de chaque fond, pour des sommets précis. Zip plus lourd.";
  const kindsS = "2 · Listes à créer";
  const formatS = "3 · Réponse de l'IA";
  const formatZipS = "Zip";
  const formatJsonS = "JSON";
  const formatHintS = empty
    ? "L'IA répond par un zip (projet.json + plans) à déposer dans « Résultat »."
    : format === "json"
      ? "L'IA répond par un JSON à copier-coller ici."
      : "L'IA répond par un zip à déposer ici.";
  const zipS = "4 · Zip pour le chat IA";
  const downloadS = "Télécharger le zip";
  const followUpS =
    "Importez ensuite la réponse de l'IA dans la section « Résultat ».";
  const noKindS = "Cochez au moins une liste à créer.";

  // helpers

  const items = input.entries.map((entry) => ({
    key: entry.path,
    label: entry.path,
    sizeBytes: entry.file.size,
  }));
  const hasKind = selectedKindKeys.length > 0;
  const hasFile = !empty || input.entries.length > 0;

  // handlers

  function handleFormatChange(_, value) {
    if (value) onFormatChange(value);
  }

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {/* 1 — description + attachments */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Typography variant="caption" sx={titleSx}>
          {contextS}
        </Typography>
        <FieldPromptIaContext
          value={input.description}
          onChange={input.setDescription}
          placeholder={placeholderS}
          maxLength={input.maxDescriptionLength}
          onFiles={input.addFiles}
          onDrop={input.addFromDrop}
          hint={hintS}
          loading={input.reading}
          disabled={disabled}
        >
          <ListPromptIaFiles
            items={items}
            onRemove={input.remove}
            disabled={disabled}
          />
        </FieldPromptIaContext>
        <Typography variant="caption" color="text.secondary">
          {baseMapsS}
        </Typography>
        {!empty && (
          <FormControlLabel
            sx={{ alignItems: "flex-start", mr: 0 }}
            control={
              <Checkbox
                size="small"
                sx={{ py: 0.25 }}
                checked={zooms}
                onChange={(e) => onZoomsChange(e.target.checked)}
                disabled={disabled}
              />
            }
            label={
              <Box>
                <Typography variant="body2">{zoomsS}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {zoomsHintS}
                </Typography>
              </Box>
            }
          />
        )}
        {Boolean(input.error) && <Alert severity="error">{input.error}</Alert>}
      </Box>

      {/* 2 — kinds of listings, per active module */}
      <Box sx={{ display: "flex", flexDirection: "column" }}>
        <Typography variant="caption" sx={titleSx}>
          {kindsS}
        </Typography>
        {kinds.map((kind) => (
          <FormControlLabel
            key={kind.key}
            sx={{ alignItems: "flex-start", mr: 0, mt: 0.5 }}
            control={
              <Checkbox
                size="small"
                sx={{ py: 0.25 }}
                checked={selectedKindKeys.includes(kind.key)}
                onChange={() => onToggleKind(kind.key)}
                disabled={disabled}
              />
            }
            label={
              <Box>
                <Typography variant="body2">{kind.label}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {kind.active
                    ? kind.description
                    : `${kind.description} — ${inactiveS}`}
                </Typography>
              </Box>
            }
          />
        ))}
      </Box>

      {/* 3 — answer format */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
        <Typography variant="caption" sx={titleSx}>
          {formatS}
        </Typography>
        {!empty && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={format}
            onChange={handleFormatChange}
            disabled={disabled}
          >
            <ToggleButton value="zip" sx={{ px: 2, py: 0.25 }}>
              {formatZipS}
            </ToggleButton>
            <ToggleButton value="json" sx={{ px: 2, py: 0.25 }}>
              {formatJsonS}
            </ToggleButton>
          </ToggleButtonGroup>
        )}
        <Typography variant="caption" color="text.secondary">
          {formatHintS}
        </Typography>
      </Box>

      {/* 4 — zip for the AI chat */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Typography variant="caption" sx={titleSx}>
          {zipS}
        </Typography>
        <SectionPromptIaZipDownload
          onDownload={input.download}
          disabled={disabled || !input.canDownload || !hasKind || !hasFile}
          building={input.building}
          built={input.downloaded}
          label={downloadS}
          followUp={followUpS}
        >
          {!hasKind && <Alert severity="info">{noKindS}</Alert>}
          {!hasFile && <Alert severity="info">{noFileS}</Alert>}
          {(input.downloaded?.warnings ?? []).map((warning) => (
            <Alert key={warning} severity="warning">
              {warning}
            </Alert>
          ))}
        </SectionPromptIaZipDownload>
      </Box>
    </Box>
  );
}
