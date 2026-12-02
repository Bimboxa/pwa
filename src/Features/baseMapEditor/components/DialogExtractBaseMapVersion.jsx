import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import {
  Alert,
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

import extractBaseMapVersionService, {
  getExtractBaseMapVersionPreview,
} from "Features/baseMaps/services/extractBaseMapVersionService";

// Confirmation of a version taken OUT of its base map: it becomes a base map
// of its own, at the same place in space. `listingId` / `sortIndex`: where
// the new base map lands in the list (defaults: same folder, natural order).
export default function DialogExtractBaseMapVersion({
  open,
  baseMapId,
  versionId,
  listingId,
  sortIndex,
  onClose,
  onDone,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Nouveau fond de plan";
  const nameS = "Nom du fond de plan";
  const cancelS = "Annuler";
  const confirmS = "Créer le fond de plan";
  const annotationsS = "Les annotations restent sur le fond de plan d'origine.";
  const rotationDroppedS =
    "Le fond de plan est vertical : la rotation de la version dans son plan ne peut pas être conservée.";

  const { canEditRecord } = useCanEditRecord();

  // state

  const [preview, setPreview] = useState(null);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  // effects

  useEffect(() => {
    if (!open || !baseMapId || !versionId) return undefined;
    let cancelled = false;
    setPreview(null);
    (async () => {
      const next = await getExtractBaseMapVersionPreview({
        baseMapId,
        versionId,
      });
      if (cancelled) return;
      setPreview(next);
      if (!next.reason) setName(next.version.label || next.baseMap.name || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [open, baseMapId, versionId]);

  // helpers

  const loaded = Boolean(preview && !preview.reason);
  const allowed = loaded && canEditRecord(preview.baseMap);
  const ready = loaded && allowed;
  const summaryS = ready
    ? `La version « ${preview.version.label || "Sans nom"} » quitte « ${preview.baseMap.name} » et devient un fond de plan, à la même position dans l'espace.`
    : "";

  // handlers

  async function handleConfirm() {
    if (!ready || loading) return;
    setLoading(true);
    try {
      const result = await extractBaseMapVersionService({
        baseMapId,
        versionId,
        name,
        listingId,
        sortIndex,
        dispatch,
      });
      onDone?.(result);
      onClose();
    } catch (error) {
      console.error("[DialogExtractBaseMapVersion]", error);
      dispatch(
        setToaster({
          message: error?.message || "Le fond de plan n'a pas pu être créé.",
          isError: true,
        })
      );
    } finally {
      setLoading(false);
    }
  }

  // render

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
              label={nameS}
              size="small"
              fullWidth
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Alert severity="info">{annotationsS}</Alert>
            {preview.placement.rotationDropped && (
              <Alert severity="warning">{rotationDroppedS}</Alert>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={!ready || loading || !name.trim()}
        >
          {confirmS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
