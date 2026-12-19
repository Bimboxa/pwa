import { useState } from "react";

import { useDispatch } from "react-redux";

import { setSelectedProjectKeyInDashboard } from "../dashboardSlice";

import useCreateProject from "Features/projects/hooks/useCreateProject";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useIsMobile from "Features/layout/hooks/useIsMobile";

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  IconButton,
  TextField,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Close, CreateNewFolderOutlined } from "@mui/icons-material";

import getDefaultProjectClientRef from "Features/projects/utils/getDefaultProjectClientRef";

// 16px inputs on a phone: iOS zooms the page on the focus of a smaller one.
const fieldSx = (isMobile) => ({
  "& .MuiOutlinedInput-root": {
    borderRadius: 2,
    bgcolor: "background.paper",
  },
  ...(isMobile && { "& .MuiInputBase-input": { fontSize: 16 } }),
});

// Mounted while the dialog is open only: the default reference is the date
// and time of the opening.
function ContentCreateProject({ onClose }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Nouveau projet";
  const subtitleS = "Un projet regroupe vos dossiers et leurs fonds de plan.";
  const namePlaceholderS = "Ex. Résidence des Tilleuls";
  const refHelperS = "Par défaut : date et heure de création.";
  const cancelS = "Annuler";
  const createS = "Créer le projet";
  const closeS = "Fermer";
  const refExistsS = "Cette référence est déjà utilisée par un autre projet.";

  // data

  const appConfig = useAppConfig();
  const createProject = useCreateProject();
  const isMobile = useIsMobile();

  const nameS = appConfig?.strings?.project?.name ?? "Nom";
  const clientRefS = appConfig?.strings?.project?.clientRef ?? "Numéro";
  // org-level nudge (e.g. « prefer creating from an existing chantier /
  // opportunité »); nothing rendered when the config has no message
  const warningS = appConfig?.strings?.project?.createWarning;

  // free projects (created without a référentiel entity) still get a default
  // type from the config (e.g. "PROJECT" for edx); undefined → stays typeless.
  // No default baseMap listings here: the dossiers come from the Krto
  // configuration chosen afterwards (or the generic fallback).
  const defaultProjectType = appConfig?.creation?.defaultProjectType;

  // state

  const [name, setName] = useState("");
  const [clientRef, setClientRef] = useState(() =>
    getDefaultProjectClientRef()
  );
  const [creating, setCreating] = useState(false);
  const [refExists, setRefExists] = useState(false);

  // helpers

  const canCreate = Boolean(name.trim()) && Boolean(clientRef.trim());

  // handlers

  async function handleCreate() {
    if (!canCreate || creating) return;
    try {
      setCreating(true);
      const project = await createProject({
        name: name.trim(),
        clientRef: clientRef.trim(),
        type: defaultProjectType,
      });
      if (project) {
        // select the created project so "Nouveau Krto" is one click away
        dispatch(setSelectedProjectKeyInDashboard(`local_${project.id}`));
        onClose();
      } else {
        // createProject returns nothing when the reference is already taken
        setRefExists(true);
      }
    } finally {
      setCreating(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    handleCreate();
  }

  // render

  return (
    <Box
      component="form"
      onSubmit={handleSubmit}
      sx={{ position: "relative", overflow: "hidden" }}
    >
      {/* tinted band — same recipe as the dashboard */}
      <Box
        sx={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 150,
          pointerEvents: "none",
          background: (theme) =>
            `linear-gradient(180deg, ${alpha(
              theme.palette.secondary.main,
              0.1
            )} 0%, ${alpha(theme.palette.secondary.main, 0)} 100%)`,
        }}
      />

      {/* header */}
      <Box
        sx={{
          position: "relative",
          display: "flex",
          alignItems: "flex-start",
          gap: 1.5,
          pl: 2.5,
          pr: 1.5,
          pt: 2.5,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            width: 44,
            height: 44,
            borderRadius: 3,
            bgcolor: "secondary.main",
            color: "secondary.contrastText",
          }}
        >
          <CreateNewFolderOutlined />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
            {titleS}
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {subtitleS}
          </Typography>
        </Box>
        <IconButton
          onClick={onClose}
          aria-label={closeS}
          sx={{ width: 40, height: 40, mt: -0.5 }}
        >
          <Close />
        </IconButton>
      </Box>

      {/* fields */}
      <Box
        sx={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          px: 2.5,
          pt: 3,
        }}
      >
        {warningS && (
          <Alert severity="warning" sx={{ py: 0, borderRadius: 2 }}>
            {warningS}
          </Alert>
        )}
        <TextField
          label={nameS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={namePlaceholderS}
          autoFocus
          required
          fullWidth
          autoComplete="off"
          slotProps={{ inputLabel: { shrink: true } }}
          sx={fieldSx(isMobile)}
        />
        <TextField
          label={clientRefS}
          value={clientRef}
          onChange={(e) => {
            setClientRef(e.target.value);
            setRefExists(false);
          }}
          error={refExists}
          helperText={refExists ? refExistsS : refHelperS}
          required
          fullWidth
          autoComplete="off"
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { sx: { fontFamily: "monospace" } },
          }}
          sx={fieldSx(isMobile)}
        />
      </Box>

      {/* actions */}
      <Box
        sx={{
          position: "relative",
          display: "flex",
          justifyContent: "flex-end",
          gap: 1,
          px: 2.5,
          pt: 3,
          pb: 2.5,
        }}
      >
        <Button
          onClick={onClose}
          color="inherit"
          sx={{ borderRadius: 99, px: 2, minHeight: 44 }}
        >
          {cancelS}
        </Button>
        <Button
          type="submit"
          variant="contained"
          color="secondary"
          disableElevation
          disabled={!canCreate || creating}
          sx={{
            borderRadius: 99,
            px: 3,
            minHeight: 44,
            minWidth: 160,
            flex: isMobile ? 1 : "none",
          }}
        >
          {creating ? <CircularProgress size={18} color="inherit" /> : createS}
        </Button>
      </Box>
    </Box>
  );
}

export default function DialogCreateProject({ open, onClose }) {
  // data

  const isMobile = useIsMobile();

  // render

  // On a phone the panel sits at the top of the screen, so the keyboard
  // never covers the fields nor the create button.
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={false}
      sx={
        isMobile
          ? { "& .MuiDialog-container": { alignItems: "flex-start" } }
          : undefined
      }
      slotProps={{
        paper: {
          sx: {
            borderRadius: 4,
            maxWidth: 440,
            ...(isMobile && {
              m: 1.5,
              mt: "calc(12px + env(safe-area-inset-top))",
              width: "calc(100% - 24px)",
            }),
          },
        },
      }}
    >
      {open && <ContentCreateProject onClose={onClose} />}
    </Dialog>
  );
}
