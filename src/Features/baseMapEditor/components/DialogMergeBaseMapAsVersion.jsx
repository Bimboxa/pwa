import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { setToaster } from "Features/layout/layoutSlice";

import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from "@mui/material";

import useCanEditRecord, {
  PERMISSION_MESSAGE,
} from "App/hooks/useCanEditRecord";

import mergeBaseMapAsVersionsService, {
  LEGACY_SOURCE_VERSION_KEY,
  getMergeBaseMapAsVersionsPreview,
} from "Features/baseMaps/services/mergeBaseMapAsVersionsService";

const ALTITUDE_EPS_M = 0.005;

function formatMeters(value) {
  return `${Math.abs(value).toLocaleString("fr-FR", {
    maximumFractionDigits: 2,
  })} m`;
}

// Confirmation of a base map dropped ON another one: the dropped base map
// (source) becomes one version of the target per version it had, and its
// annotations move to the target. Names are editable before the write.
export default function DialogMergeBaseMapAsVersion({
  open,
  sourceBaseMapId,
  targetBaseMapId,
  onClose,
  onDone,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Nouvelle version";
  const baseMapNameS = "Nom du fond de plan";
  const versionsS = "Versions";
  const existingS = "existante";
  const newS = "nouvelle";
  const cancelS = "Annuler";
  const confirmS = "Créer la version";
  const notParallelS =
    "Les deux fonds de plan ne sont pas parallèles (ou n'ont pas d'échelle) : la position relative ne peut pas être conservée. La nouvelle version sera centrée sur le fond de plan, à recaler ensuite.";
  const keepsPlacementS =
    "La position, l'échelle et la rotation relatives des deux fonds de plan sont conservées.";

  // data

  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);

  const { canEditRecord } = useCanEditRecord();

  // state

  const [preview, setPreview] = useState(null);
  const [targetName, setTargetName] = useState("");
  const [labels, setLabels] = useState({});
  const [loading, setLoading] = useState(false);

  // effects

  useEffect(() => {
    if (!open || !sourceBaseMapId || !targetBaseMapId) return undefined;
    let cancelled = false;
    setPreview(null);
    (async () => {
      const next = await getMergeBaseMapAsVersionsPreview({
        sourceBaseMapId,
        targetBaseMapId,
      });
      if (cancelled) return;
      setPreview(next);
      if (next.reason) return;
      const multi = next.sourceVersions.length > 1;
      const initial = {};
      for (const v of next.targetVersions) initial[v.id] = v.label || "";
      if (next.sourceVersions.length === 0) {
        initial[LEGACY_SOURCE_VERSION_KEY] = next.source.name || "";
      }
      for (const v of next.sourceVersions) {
        initial[v.id] = multi
          ? `${next.source.name} – ${v.label || "Sans nom"}`
          : next.source.name || v.label || "";
      }
      setLabels(initial);
      setTargetName(next.target.name || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [open, sourceBaseMapId, targetBaseMapId]);

  // helpers

  const loaded = Boolean(preview && !preview.reason);
  const allowed =
    loaded && canEditRecord(preview.source) && canEditRecord(preview.target);
  const ready = loaded && allowed;
  const incomingRows = !ready
    ? []
    : preview.sourceVersions.length > 0
      ? preview.sourceVersions.map((v) => v.id)
      : [LEGACY_SOURCE_VERSION_KEY];
  const existingRows = ready ? preview.targetVersions.map((v) => v.id) : [];
  const annotationsCount = ready ? preview.annotationsCount : 0;
  const altitudeGapM = ready ? preview.placement.altitudeGapM : 0;
  const hasAltitudeGap = Math.abs(altitudeGapM) > ALTITUDE_EPS_M;
  const incomingCount = incomingRows.length;

  const summaryS = ready
    ? incomingCount > 1
      ? `« ${preview.source.name} » et ses ${incomingCount} versions deviennent des versions de « ${preview.target.name} ». Le fond de plan « ${preview.source.name} » disparaît de la liste ; ses images sont conservées.`
      : `« ${preview.source.name} » devient une version de « ${preview.target.name} ». Le fond de plan « ${preview.source.name} » disparaît de la liste ; son image est conservée.`
    : "";
  const annotationsS =
    annotationsCount > 1
      ? `${annotationsCount} annotations seront déplacées vers « ${targetName || preview?.target?.name} ».`
      : `1 annotation sera déplacée vers « ${targetName || preview?.target?.name} ».`;
  const altitudeS = `Les deux fonds de plan sont séparés de ${formatMeters(altitudeGapM)} en altitude : les annotations déplacées prennent l'altitude du fond de plan cible.`;

  // handlers

  function handleLabelChange(id, value) {
    setLabels((prev) => ({ ...prev, [id]: value }));
  }

  async function handleConfirm() {
    if (!ready || loading) return;
    setLoading(true);
    try {
      const result = await mergeBaseMapAsVersionsService({
        sourceBaseMapId,
        targetBaseMapId,
        targetName,
        versionLabelsById: labels,
        dispatch,
      });
      if (selectedBaseMapId === sourceBaseMapId) {
        dispatch(setSelectedMainBaseMapId(targetBaseMapId));
      }
      onDone?.(result);
      onClose();
    } catch (error) {
      console.error("[DialogMergeBaseMapAsVersion]", error);
      dispatch(
        setToaster({
          message: error?.message || "La version n'a pas pu être créée.",
          isError: true,
        })
      );
    } finally {
      setLoading(false);
    }
  }

  // render

  function renderVersionRow(id, tagS) {
    return (
      <Box key={id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <TextField
          size="small"
          fullWidth
          value={labels[id] ?? ""}
          onChange={(e) => handleLabelChange(id, e.target.value)}
        />
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ width: 64, flexShrink: 0 }}
        >
          {tagS}
        </Typography>
      </Box>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{titleS}</DialogTitle>
      <DialogContent
        sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}
      >
        {preview?.reason && <Alert severity="error">{preview.reason}</Alert>}
        {loaded && !allowed && (
          <Alert severity="error">{PERMISSION_MESSAGE}</Alert>
        )}

        {ready && (
          <>
            <Typography variant="body2">{summaryS}</Typography>

            <TextField
              label={baseMapNameS}
              size="small"
              fullWidth
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
            />

            <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <Typography variant="caption" color="text.secondary">
                {versionsS}
              </Typography>
              {existingRows.map((id) => renderVersionRow(id, existingS))}
              {incomingRows.map((id) => renderVersionRow(id, newS))}
            </Box>

            <Alert
              severity={preview.placement.keepsPlacement ? "info" : "warning"}
            >
              {preview.placement.keepsPlacement
                ? keepsPlacementS
                : notParallelS}
            </Alert>

            {annotationsCount > 0 && (
              <Alert severity="warning">{annotationsS}</Alert>
            )}
            {annotationsCount > 0 && hasAltitudeGap && (
              <Alert severity="warning">{altitudeS}</Alert>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={!ready || loading}
        >
          {confirmS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
