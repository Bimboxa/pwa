import { useState } from "react";

import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import { Box, Button, Chip, CircularProgress, Typography } from "@mui/material";
import { Download, Map as MapIcon } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import downloadBlob from "Features/files/utils/downloadBlob";

import createBaseMapShareZip from "../services/createBaseMapShareZip";

// « Plan de repérage » card of the Export tool — module Dessin, 2D editor
// (the gate lives in PanelPrint). One file holding the active base map and
// the annotations drawn on it in the scope, loaded back from the « Plan de
// repérage » source of the base map creation section
// (docs/baseMaps/REPERAGE_PLAN_FILE.md).
export default function SectionReperagePlanExport({ annotations, baseMap }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Plan de repérage";
  const descriptionS =
    "Fond de plan actif et ses annotations dans un seul fichier, à recharger " +
    "depuis « Nouveau fond de plan › Plan de repérage ».";
  const downloadS = "Télécharger (.zip)";
  const exportingS = "Export en cours…";
  const errorS = "Le plan de repérage n'a pas pu être exporté.";

  // state

  const [exporting, setExporting] = useState(false);

  // helpers

  const disabled = !baseMap?.id || exporting;

  // handlers

  async function handleDownload() {
    if (disabled) return;
    setExporting(true);
    try {
      const file = await createBaseMapShareZip({
        baseMapId: baseMap.id,
        annotationIds: annotations.map((annotation) => annotation.id),
        filePrefix: "plan_reperage",
      });
      downloadBlob(file, file.name);
    } catch (error) {
      console.error("[SectionReperagePlanExport] export failed", error);
      dispatch(setToaster({ message: errorS, severity: "error" }));
    } finally {
      setExporting(false);
    }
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
          <MapIcon fontSize="small" color="action" />
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {titleS}
          </Typography>
        </Box>
        <Chip label={annotations.length} size="small" />
      </Box>

      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mb: 1 }}
      >
        {descriptionS}
      </Typography>

      <Button
        size="small"
        variant="outlined"
        fullWidth
        startIcon={
          exporting ? (
            <CircularProgress size={14} thickness={5} />
          ) : (
            <Download sx={{ fontSize: 16 }} />
          )
        }
        disabled={disabled}
        onClick={handleDownload}
        sx={{ textTransform: "none" }}
      >
        {exporting ? exportingS : downloadS}
      </Button>
    </WhiteSectionGeneric>
  );
}
