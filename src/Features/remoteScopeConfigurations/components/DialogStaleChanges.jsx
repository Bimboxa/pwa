import { useDispatch, useSelector } from "react-redux";

import {
  setStaleChangesDialogOpen,
  setStaleChangesReminderDisabled,
} from "../remoteScopeConfigurationsSlice";

import { notifyDialogDismissed } from "../services/localChangeTracker";

import { Box, Dialog, DialogTitle, Typography } from "@mui/material";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";

import ButtonGeneric from "Features/layout/components/ButtonGeneric";

export default function DialogStaleChanges({ onConfirmSave }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Sauvegarde recommandée";
  const neverS = "Ne plus afficher";
  const laterS = "Plus tard";
  const saveNowS = "Sauvegarder maintenant";

  // data

  const open = useSelector(
    (s) => s.remoteScopeConfigurations.staleChangesDialogOpen
  );

  // handlers

  function handleClose() {
    dispatch(setStaleChangesDialogOpen(false));
    notifyDialogDismissed();
  }

  function handleNeverShowAgain() {
    dispatch(setStaleChangesReminderDisabled(true));
    notifyDialogDismissed();
  }

  function handleSaveNow() {
    dispatch(setStaleChangesDialogOpen(false));
    notifyDialogDismissed();
    if (onConfirmSave) onConfirmSave();
  }

  // render

  // Plain MUI Dialog (not DialogGeneric): this prompt must stay a compact
  // modal on mobile instead of taking the full screen.
  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      maxWidth="xs"
      disableEnforceFocus
    >
      <DialogTitle>{titleS}</DialogTitle>

      <Typography
        variant="body2"
        sx={{ px: 3, pb: 2, color: "text.secondary" }}
      >
        Votre dernière modification date d&apos;il y a plus de 30 minutes.
        Voulez-vous sauvegarder une nouvelle version sur le serveur ?
      </Typography>

      <Box
        sx={{
          px: 3,
          pb: 3,
          display: "flex",
          flexDirection: "column",
          gap: 1,
        }}
      >
        <ButtonGeneric
          variant="contained"
          color="primary"
          startIcon={<CloudUploadIcon />}
          onClick={handleSaveNow}
          label={saveNowS}
        />
        <Box sx={{ display: "flex", gap: 1 }}>
          <ButtonGeneric
            variant="text"
            onClick={handleNeverShowAgain}
            label={neverS}
            sx={{ flex: 1 }}
          />
          <ButtonGeneric
            variant="outlined"
            onClick={handleClose}
            label={laterS}
            sx={{ flex: 1 }}
          />
        </Box>
      </Box>
    </Dialog>
  );
}
