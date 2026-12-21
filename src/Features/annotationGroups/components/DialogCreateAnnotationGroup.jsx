import { useState } from "react";

import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  TextField,
} from "@mui/material";

import useCreateAnnotationGroup from "../hooks/useCreateAnnotationGroup";

// Creation dialog of an annotation group (name only). `annotationIds`
// (optional): the annotations offered to be moved into the new group — a
// checkbox, ticked by default.
export default function DialogCreateAnnotationGroup({
  open,
  onClose,
  annotationIds,
}) {
  // strings

  const titleS = "Nouveau groupe";
  const nameS = "Nom du groupe";
  const cancelS = "Annuler";
  const createS = "Créer";
  const count = annotationIds?.length ?? 0;
  const addSelectionS =
    count > 1
      ? `Y ajouter les ${count} annotations sélectionnées`
      : "Y ajouter l'annotation sélectionnée";

  // data

  const createAnnotationGroup = useCreateAnnotationGroup();

  // state

  const [name, setName] = useState("");
  const [addSelection, setAddSelection] = useState(true);
  const [saving, setSaving] = useState(false);

  // helpers

  const canCreate = Boolean(name.trim()) && !saving;

  // handlers

  async function handleCreate() {
    if (!canCreate) return;
    setSaving(true);
    try {
      await createAnnotationGroup({
        name,
        annotationIds: count > 0 && addSelection ? annotationIds : null,
      });
      onClose?.();
    } finally {
      setSaving(false);
    }
  }

  // render

  if (!open) return null;

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{titleS}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          size="small"
          margin="dense"
          label={nameS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            // the editors' hotkeys must not fire while typing
            e.stopPropagation();
            if (e.key === "Enter") handleCreate();
          }}
        />
        {count > 0 && (
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={addSelection}
                onChange={(e) => setAddSelection(e.target.checked)}
              />
            }
            label={addSelectionS}
            slotProps={{ typography: { variant: "body2" } }}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button
          variant="contained"
          disabled={!canCreate}
          onClick={handleCreate}
        >
          {createS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
