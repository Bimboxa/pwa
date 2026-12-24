import { useState } from "react";

import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  TextField,
  Typography,
} from "@mui/material";

import FieldModuleIconPicker from "Features/scopeConfig/components/FieldModuleIconPicker";

import { PLUGIN_PERMISSIONS } from "../constants/pluginPermissions";
import { normalizePluginUrl } from "../utils/pluginUrls";

// Review of a plugin before it is installed (or of an installed one, to
// change it): its name, the address it is served from and the permissions
// it receives. The values come from a manifest file — the user confirms
// them, this is where the plugin gets trusted. Mounted only while open
// (keyed by the caller), so the draft seeds the state once.
export default function DialogInstallPlugin({
  draft,
  isUpdate,
  scopeLabel,
  onClose,
  onConfirm,
}) {
  // strings

  const titleS = isUpdate ? "Modifier le plugin" : "Ajouter un plugin";
  const labelS = "Nom du module";
  const shortLabelS = "Nom court (bandeau de gauche)";
  const urlS = "Adresse de l'application";
  const urlHelperS =
    "Page d'entrée du plugin (https://…/index.html). Les écrans du manifeste sont lus par rapport à cette adresse.";
  const urlInvalidS =
    "Adresse invalide : elle doit commencer par http:// ou https://.";
  const iconS = "Icône";
  const permissionsS = "Autorisations";
  const requestedS = "demandée par le plugin";
  const enableS = `Activer le module (${scopeLabel} ouvert)`;
  const cancelS = "Annuler";
  const confirmS = isUpdate ? "Enregistrer" : "Installer";

  // state

  const [label, setLabel] = useState(draft.label ?? "");
  const [shortLabel, setShortLabel] = useState(draft.shortLabel ?? "");
  const [url, setUrl] = useState(draft.url ?? "");
  const [iconKey, setIconKey] = useState(draft.iconKey);
  const [granted, setGranted] = useState(draft.grantedPermissions ?? []);
  const [enableInScope, setEnableInScope] = useState(true);

  // helpers

  const normalizedUrl = normalizePluginUrl(url);
  const urlInvalid = Boolean(url.trim()) && !normalizedUrl;
  const origin = normalizedUrl ? new URL(normalizedUrl).origin : null;
  const requested = draft.requestedPermissions ?? [];
  const canConfirm = Boolean(normalizedUrl) && Boolean(label.trim());

  const warningS = origin
    ? `Ce plugin est une application web tierce, servie par ${origin}. Les autorisations cochées lui ouvrent les données du plan ouvert : n'installez qu'un plugin dont vous connaissez l'auteur.`
    : "Un plugin est une application web tierce : les autorisations cochées lui ouvrent les données du plan ouvert.";

  // handlers

  function handleTogglePermission(key) {
    setGranted((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function handleConfirm() {
    if (!canConfirm) return;
    // The manifest address of the file only holds for the file's own
    // address: another address means the manifest published beside it.
    const sameUrl = normalizedUrl === normalizePluginUrl(draft.url);
    onConfirm(
      {
        ...draft,
        label: label.trim(),
        shortLabel: shortLabel.trim() || label.trim(),
        url: normalizedUrl,
        manifestUrl: sameUrl ? draft.manifestUrl : null,
        iconKey,
        grantedPermissions: granted,
      },
      { enableInScope: Boolean(scopeLabel) && enableInScope }
    );
  }

  // render

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      // the app hotkeys must not fire while typing here
      onKeyDown={(e) => e.stopPropagation()}
    >
      <DialogTitle>{titleS}</DialogTitle>

      <DialogContent>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          <Alert severity="warning">{warningS}</Alert>

          <TextField
            fullWidth
            size="small"
            label={urlS}
            placeholder="https://…/index.html"
            value={url}
            error={urlInvalid}
            onChange={(e) => setUrl(e.target.value)}
            helperText={urlInvalid ? urlInvalidS : urlHelperS}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          <Box sx={{ display: "flex", gap: 2 }}>
            <TextField
              fullWidth
              size="small"
              label={labelS}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              label={shortLabelS}
              value={shortLabel}
              onChange={(e) => setShortLabel(e.target.value)}
            />
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {iconS}
            </Typography>
            <FieldModuleIconPicker value={iconKey} onChange={setIconKey} />
          </Box>

          <Box>
            <Typography variant="subtitle2">{permissionsS}</Typography>
            <Box sx={{ display: "flex", flexDirection: "column" }}>
              {PLUGIN_PERMISSIONS.map((permission) => (
                <FormControlLabel
                  key={permission.key}
                  control={
                    <Checkbox
                      size="small"
                      checked={granted.includes(permission.key)}
                      onChange={() => handleTogglePermission(permission.key)}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      {permission.label}
                      {requested.includes(permission.key) && (
                        <Typography
                          component="span"
                          variant="caption"
                          color="text.secondary"
                        >
                          {` — ${requestedS}`}
                        </Typography>
                      )}
                    </Typography>
                  }
                />
              ))}
            </Box>
          </Box>

          {Boolean(scopeLabel) && !isUpdate && (
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={enableInScope}
                  onChange={(e) => setEnableInScope(e.target.checked)}
                />
              }
              label={<Typography variant="body2">{enableS}</Typography>}
            />
          )}
        </Box>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button
          variant="contained"
          disabled={!canConfirm}
          onClick={handleConfirm}
        >
          {confirmS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
