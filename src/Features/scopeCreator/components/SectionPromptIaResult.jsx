import { useEffect, useRef } from "react";

import { Alert, Box, Chip, Typography } from "@mui/material";

import useScopeWording from "Features/scopes/hooks/useScopeWording";
import DropZonePromptIaProject from "Features/promptIaProject/components/DropZonePromptIaProject";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useScopeZipOutput from "../hooks/useScopeZipOutput";

import getPromptIaSummaryChips, {
  plural,
} from "Features/promptIaProject/utils/getPromptIaSummaryChips";
import normalizePromptIaScopeOutput from "Features/promptIaProject/utils/normalizePromptIaScopeOutput";

const sectionCardSx = {
  border: "1px solid",
  borderColor: "divider",
  borderRadius: 2,
  bgcolor: "background.paper",
  p: 1.5,
};

/*
 * Left-column card of the « Depuis un zip » recap (configuration kind
 * PROMPT_IA): the dropped zip, read and summarized. It is either the zip of
 * an existing Krto (« Télécharger le zip » of the SCOPE module — output.kind
 * "KRTO", loaded as is with its own configuration) or the zip given back by
 * the AI chat (output.kind "PROMPT_IA"). The
 * request side (description, attachments, zip for the chat) is
 * SectionPromptIaRequest, in the right column. The read output lives here —
 * mounted with the recap, released when it closes. `onOutputChange(output |
 * null)` hands the parent the parsed output (null while reading or on
 * error): it drives the create button.
 */
export default function SectionPromptIaResult({
  scopeName,
  disabled = false,
  onOutputChange,
}) {
  // strings

  const scopeW = useScopeWording();
  const titleS = "3 · Zip";
  const dropS = "Glisser & déposer un zip";
  const dropSubS = `Zip téléchargé depuis ${scopeW.a}, ou zip renvoyé par le chat IA (projet.json + PDFs des fonds de plan…)`;
  const krtoZipS = `Zip téléchargé depuis ${scopeW.a}`;
  const configurationS = "Configuration";
  const unknownConfigurationS =
    "La configuration d'origine est inconnue ici : la création se fera sans configuration reconnue.";
  const linkedListingsS = `Les listes liées depuis ${scopeW.another} ne sont pas reprises.`;
  const krtoZipInfoS =
    "Reprise à l'identique, avec la configuration d'origine. Les fonds de plan déjà présents dans ce projet sont réutilisés.";
  const referenceLabelByType = {
    SATELLITE: "Référence : image satellite",
    BASE_MAP: "Référence : fond de plan",
  };

  // data

  const appConfig = useAppConfig();
  const output = useScopeZipOutput();

  // the parent only keeps the parsed output; the callback may change every
  // render, the output rarely.
  const onOutputChangeRef = useRef(onOutputChange);
  onOutputChangeRef.current = onOutputChange;
  useEffect(() => {
    onOutputChangeRef.current?.(output.output);
  }, [output.output]);

  // helpers

  const isKrtoZip = output.output?.kind === "KRTO";
  const krtoSummary = isKrtoZip ? output.output.summary : null;
  const read = isKrtoZip ? null : output.output;

  // Krto zip: its own configuration is the one the new Krto gets
  const krtoConfigurationKey = krtoSummary?.scope?.configurationKey ?? null;
  const krtoConfiguration = krtoConfigurationKey
    ? appConfig?.features?.krtoConfigurations?.items?.find(
        (c) => c.key === krtoConfigurationKey
      )
    : null;
  const krtoChips = krtoSummary
    ? [
        plural(krtoSummary.counts.baseMaps, "fond de plan", "fonds de plan"),
        plural(krtoSummary.counts.listings, "liste", "listes"),
        plural(krtoSummary.counts.templates, "modèle", "modèles"),
        plural(krtoSummary.counts.annotations, "annotation", "annotations"),
      ]
    : [];
  const krtoOriginS = krtoSummary
    ? [
        krtoZipS,
        [krtoSummary.projectName, krtoSummary.scope?.name]
          .filter(Boolean)
          .join(" · "),
        krtoConfiguration
          ? `${configurationS} : ${krtoConfiguration.name}`
          : null,
      ]
        .filter(Boolean)
        .join(" — ")
    : "";
  const krtoWarnings = krtoSummary
    ? [
        ...(krtoConfigurationKey && !krtoConfiguration
          ? [unknownConfigurationS]
          : []),
        ...(krtoSummary.linkedListingsCount > 0 ? [linkedListingsS] : []),
      ]
    : [];

  const summaryChips = getPromptIaSummaryChips(read?.summary, {
    withScopes: false,
  });
  const site = read?.data?.site;
  const siteS = [site?.address, referenceLabelByType[site?.reference?.type]]
    .filter(Boolean)
    .join(" — ");
  const warnings = read
    ? [
        ...normalizePromptIaScopeOutput(read.data, {
          scopeId: "preview",
          scopeName: scopeName || scopeW.Noun,
        }).warnings,
        ...(read.data.warnings ?? []),
      ]
    : [];

  // handlers

  function handleDrop(dataTransfer) {
    output.loadZip(Array.from(dataTransfer.files ?? [])[0]);
  }

  function handleFiles(files) {
    output.loadZip(files[0]);
  }

  // render

  return (
    <Box sx={sectionCardSx}>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 1 }}>
        {titleS}
      </Typography>

      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <DropZonePromptIaProject
          label={output.fileName && output.output ? output.fileName : dropS}
          subLabel={dropSubS}
          onDrop={handleDrop}
          onFiles={handleFiles}
          accept=".zip,application/zip"
          loading={output.reading}
          disabled={disabled}
        />
        {Boolean(output.error) && (
          <Alert severity="error">{output.error}</Alert>
        )}
        {krtoSummary && (
          <>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
              {krtoChips.map((label) => (
                <Chip key={label} label={label} size="small" />
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary">
              {krtoOriginS}
            </Typography>
            <Alert severity="info">{krtoZipInfoS}</Alert>
            {krtoWarnings.length > 0 && (
              <Alert severity="warning">
                {krtoWarnings.map((message, index) => (
                  <Typography
                    key={index}
                    variant="caption"
                    sx={{ display: "block" }}
                  >
                    {message}
                  </Typography>
                ))}
              </Alert>
            )}
          </>
        )}
        {read && (
          <>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
              {summaryChips.map((label) => (
                <Chip key={label} label={label} size="small" />
              ))}
            </Box>
            {Boolean(siteS) && (
              <Typography variant="caption" color="text.secondary">
                {siteS}
              </Typography>
            )}
            {Boolean(read.data.note) && (
              <Alert severity="info">{read.data.note}</Alert>
            )}
            {warnings.length > 0 && (
              <Alert severity="warning">
                {warnings.map((message, index) => (
                  <Typography
                    key={index}
                    variant="caption"
                    sx={{ display: "block" }}
                  >
                    {message}
                  </Typography>
                ))}
              </Alert>
            )}
          </>
        )}
      </Box>
    </Box>
  );
}
