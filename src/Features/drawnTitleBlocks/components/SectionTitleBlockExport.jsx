import { useState } from "react";

import { useSelector } from "react-redux";

import { Box, Button, Chip, CircularProgress, Typography } from "@mui/material";
import { Close, Save, ViewQuilt } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import { useDrawnTitleBlock } from "../hooks/useDrawnTitleBlocks";
import useCloseTitleBlockEditor from "../hooks/useCloseTitleBlockEditor";
import saveDrawnTitleBlockFromBaseMapService from "../services/saveDrawnTitleBlockFromBaseMapService";
import { getOrientationLabel } from "../constants/titleBlockContent";

// « Cartouche » card of the Export tool — only in the temporary editing
// project of a drawn title block (project.isTitleBlockEditor, gate in
// PanelPrint). Saves the annotations of the sheet as the title block content;
// `annotations` must come fully resolved from useAnnotationsV2.
export default function SectionTitleBlockExport({
  project,
  baseMap,
  annotations,
}) {
  // strings

  const titleS = "Cartouche";
  const saveS = "Enregistrer le cartouche";
  const saveAndCloseS = "Enregistrer et fermer";
  const closeS = "Fermer sans enregistrer";
  const helperS =
    "Les annotations de la feuille forment le cartouche. Un texte sans gabarit est fixe ; un texte relié à un gabarit suit le « Contenu » du gabarit (libre = champ à remplir sur chaque document).";
  const closeConfirmS =
    "Fermer l'éditeur ? Les modifications non enregistrées du cartouche seront perdues.";

  // data

  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const titleBlock = useDrawnTitleBlock(project?.titleBlockId);
  const closeTitleBlockEditor = useCloseTitleBlockEditor();

  // state

  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  // helpers

  const disabled = !baseMap || !titleBlock || saving;
  const sheetS = titleBlock
    ? `${titleBlock.format} · ${getOrientationLabel(titleBlock.orientation)}`
    : "";

  // handlers

  async function save() {
    setSaving(true);
    try {
      const saved = await saveDrawnTitleBlockFromBaseMapService({
        titleBlockId: titleBlock.id,
        baseMapId: baseMap.id,
        scopeId,
        annotations,
      });
      setResult(saved ? { ok: true, ...saved } : { ok: false });
      return Boolean(saved);
    } catch (e) {
      console.error("[SectionTitleBlockExport] save failed", e);
      setResult({ ok: false });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (disabled) return;
    await save();
  }

  async function handleSaveAndClose() {
    if (disabled) return;
    const ok = await save();
    if (ok) await closeTitleBlockEditor(project.id);
  }

  async function handleClose() {
    if (!window.confirm(closeConfirmS)) return;
    await closeTitleBlockEditor(project.id);
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          mb: 0.5,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <ViewQuilt fontSize="small" color="action" />
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {titleS}
          </Typography>
        </Box>
        <Chip label={annotations.length} size="small" />
      </Box>

      {titleBlock && (
        <Typography variant="body2" sx={{ mb: 0.5 }}>
          {titleBlock.name} — {sheetS}
        </Typography>
      )}

      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mb: 1 }}
      >
        {helperS}
      </Typography>

      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Button
          size="small"
          variant="contained"
          fullWidth
          startIcon={
            saving ? (
              <CircularProgress size={14} thickness={5} />
            ) : (
              <Save sx={{ fontSize: 16 }} />
            )
          }
          disabled={disabled}
          onClick={handleSaveAndClose}
          sx={{ textTransform: "none" }}
        >
          {saveAndCloseS}
        </Button>
        <Button
          size="small"
          variant="outlined"
          fullWidth
          disabled={disabled}
          onClick={handleSave}
          sx={{ textTransform: "none" }}
        >
          {saveS}
        </Button>
        <Button
          size="small"
          color="inherit"
          fullWidth
          startIcon={<Close sx={{ fontSize: 16 }} />}
          disabled={saving}
          onClick={handleClose}
          sx={{ textTransform: "none" }}
        >
          {closeS}
        </Button>
      </Box>

      {result && (
        <Typography
          variant="caption"
          color={result.ok ? "success.main" : "error.main"}
          sx={{ display: "block", mt: 1 }}
        >
          {result.ok
            ? `Cartouche enregistré : ${result.annotationsCount} annotation(s), ${result.fieldsCount} champ(s) libre(s).`
            : "L'enregistrement a échoué."}
        </Typography>
      )}
    </WhiteSectionGeneric>
  );
}
