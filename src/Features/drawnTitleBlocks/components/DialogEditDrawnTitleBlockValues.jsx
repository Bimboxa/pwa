import { useEffect, useState } from "react";

import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from "@mui/material";

// Free fields of a drawn title block for one document (capture: the scope,
// carnet: the portfolio): one input per field — a field is the set of texts
// of one « Libre » template, named after it. `values` are the stored ones;
// a field never filled in starts from the text drawn in the editor.
export default function DialogEditDrawnTitleBlockValues({
  open,
  onClose,
  titleBlock,
  values,
  onSave,
}) {
  // strings

  const titleS = "Cartouche";
  const emptyS =
    "Ce cartouche n'a pas de champ libre. Ajoutez un texte relié à un gabarit de contenu « Libre » pour en créer un.";
  const cancelS = "Annuler";
  const saveS = "Enregistrer";

  // state

  const [draft, setDraft] = useState({});

  // helpers

  const fields = titleBlock?.render?.fields ?? [];

  // effects

  useEffect(() => {
    if (!open) return;
    const next = {};
    (titleBlock?.render?.fields ?? []).forEach((field) => {
      next[field.key] =
        values && field.key in values
          ? (values[field.key] ?? "")
          : (field.defaultValue ?? "");
    });
    setDraft(next);
    // re-seeded when the dialog opens only: typing must not be reset
  }, [open, titleBlock?.id]);

  // handlers

  function stop(e) {
    e.stopPropagation();
  }

  function handleSave() {
    onSave?.(draft);
    onClose?.();
  }

  // render

  return (
    <Dialog
      open={Boolean(open)}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      onClick={stop}
      onDoubleClick={stop}
      onMouseDown={stop}
      onKeyDown={stop}
    >
      <DialogTitle>
        {titleS}
        {titleBlock?.name ? ` — ${titleBlock.name}` : ""}
      </DialogTitle>
      <DialogContent>
        {fields.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        )}
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          {fields.map((field) => (
            <TextField
              key={field.key}
              size="small"
              multiline
              label={field.label}
              value={draft[field.key] ?? ""}
              onChange={(e) =>
                setDraft((d) => ({ ...d, [field.key]: e.target.value }))
              }
            />
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ textTransform: "none" }}>
          {cancelS}
        </Button>
        <Button
          variant="contained"
          disabled={fields.length === 0}
          onClick={handleSave}
          sx={{ textTransform: "none" }}
        >
          {saveS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
