import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setNewVersionDialogOpen,
  setNewVersionUpdating,
} from "../appConfigSlice";

import {
  Alert,
  AlertTitle,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";

import updateApp, { UPDATE_ERROR_OFFLINE } from "../services/updateApp";

const LAST_SEEN_VERSION_KEY = "appLastSeenVersion";

export default function DialogNewVersion() {
  const dispatch = useDispatch();

  // strings

  const updateS = "Mettre à jour maintenant";
  const updatingS = "Téléchargement de la mise à jour…";
  const laterS = "Plus tard";
  const offlineErrorS =
    "Vous êtes hors ligne : la mise à jour sera possible une fois la connexion rétablie.";
  const downloadErrorS =
    "Le téléchargement de la mise à jour a échoué. Vérifiez votre connexion puis réessayez.";

  // data

  const open = useSelector((s) => s.appConfig.newVersionDialogOpen);
  const newVersion = useSelector((s) => s.appConfig.newVersionAvailable);
  const updating = useSelector((s) => s.appConfig.newVersionUpdating);

  // state

  const [errorMessage, setErrorMessage] = useState(null);

  // helpers

  // Optional "important message" published in version.json: shown in a
  // warning banner above the changelog, hidden when absent or blank.
  const hasWarning = Boolean(newVersion?.mainWarningMessage?.trim());

  // handlers

  function handleLater() {
    // The download cannot be cancelled: keep the dialog up until the reload.
    if (updating) return;
    if (newVersion?.version) {
      localStorage.setItem(LAST_SEEN_VERSION_KEY, newVersion.version);
    }
    setErrorMessage(null);
    dispatch(setNewVersionDialogOpen(false));
  }

  async function handleUpdateNow() {
    setErrorMessage(null);
    dispatch(setNewVersionUpdating(true));
    try {
      // Resolves only by reloading the page: no success branch here.
      await updateApp({ version: newVersion?.version });
    } catch (err) {
      setErrorMessage(
        err?.message === UPDATE_ERROR_OFFLINE ? offlineErrorS : downloadErrorS
      );
      dispatch(setNewVersionUpdating(false));
    }
  }

  // render

  if (!newVersion) return null;

  return (
    <Dialog open={open} onClose={handleLater} maxWidth="sm" fullWidth>
      <DialogTitle>
        {`Nouvelle version disponible (v.${newVersion.version})`}
      </DialogTitle>
      <DialogContent dividers>
        {hasWarning && (
          <Alert severity="warning" sx={{ mb: 2, whiteSpace: "pre-wrap" }}>
            <AlertTitle>Important</AlertTitle>
            {newVersion.mainWarningMessage}
          </Alert>
        )}
        <Typography sx={{ whiteSpace: "pre-wrap" }}>
          {newVersion.description}
        </Typography>
        {errorMessage && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {errorMessage}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleLater} disabled={updating}>
          {laterS}
        </Button>
        <Button
          onClick={handleUpdateNow}
          variant="contained"
          color="primary"
          loading={updating}
          loadingPosition="start"
        >
          {updating ? updatingS : updateS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
