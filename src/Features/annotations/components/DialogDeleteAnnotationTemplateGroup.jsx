import { useEffect, useState } from "react";

import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  FormControlLabel,
  Checkbox,
} from "@mui/material";

import useAnnotationTemplateGroupActions from "../hooks/useAnnotationTemplateGroupActions";

// Delete dialog of a template group. By default only the group goes (its
// templates are kept, ungrouped); the checkbox also deletes its templates in
// one batch — with their annotations, hence the count.
export default function DialogDeleteAnnotationTemplateGroup({
  open,
  onClose,
  listingId,
  groupKey,
  groupLabel,
  templates,
}) {
  // data

  const { deleteGroup, getGroupAnnotationCount } =
    useAnnotationTemplateGroupActions();

  // state

  const [deleteTemplates, setDeleteTemplates] = useState(false);
  const [annotationCount, setAnnotationCount] = useState(0);
  const [loading, setLoading] = useState(false);

  // helpers

  const templateCount = templates?.length ?? 0;
  const templateIdsKey = (templates ?? []).map((t) => t.id).join(",");

  // strings

  const title = "Supprimer le groupe";
  const cancelS = "Annuler";
  const deleteS = "Supprimer";
  const messageS = `Supprimer le groupe « ${groupLabel} » ?`;
  const keepS =
    templateCount > 1
      ? `Ses ${templateCount} gabarits sont conservés, sans groupe.`
      : "Son gabarit est conservé, sans groupe.";
  const checkboxS =
    templateCount > 1
      ? `Supprimer aussi les ${templateCount} gabarits du groupe`
      : "Supprimer aussi le gabarit du groupe";
  const warningS =
    annotationCount > 1
      ? `${annotationCount} annotations dessinées avec ces gabarits seront supprimées.`
      : annotationCount === 1
        ? "1 annotation dessinée avec ces gabarits sera supprimée."
        : "";

  // effects

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDeleteTemplates(false);
    getGroupAnnotationCount(templateIdsKey ? templateIdsKey.split(",") : [])
      .then((count) => {
        if (!cancelled) setAnnotationCount(count);
      })
      .catch(() => {
        if (!cancelled) setAnnotationCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [open, templateIdsKey]);

  // handlers

  async function handleConfirm() {
    setLoading(true);
    try {
      await deleteGroup(listingId, groupKey, { deleteTemplates });
      onClose();
    } finally {
      setLoading(false);
    }
  }

  // render

  if (!open) return null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Typography variant="body2">{messageS}</Typography>
        {templateCount > 0 && (
          <>
            {!deleteTemplates && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5 }}
              >
                {keepS}
              </Typography>
            )}
            <FormControlLabel
              sx={{ mt: 1 }}
              control={
                <Checkbox
                  size="small"
                  checked={deleteTemplates}
                  onChange={(e) => setDeleteTemplates(e.target.checked)}
                />
              }
              label={<Typography variant="body2">{checkboxS}</Typography>}
            />
            {deleteTemplates && Boolean(warningS) && (
              <Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
                {warningS}
              </Typography>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={loading}>
          {cancelS}
        </Button>
        <Button
          onClick={handleConfirm}
          color="error"
          variant="contained"
          disabled={loading}
        >
          {deleteS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
