import { useEffect, useState } from "react";

import { useSelector } from "react-redux";

import useScopeWording from "Features/scopes/hooks/useScopeWording";
import { selectPluginUrlsByKey } from "Features/scopeConfig/utils/scopeConfigSelectors";

import useScopeConfigActions from "Features/scopeConfig/hooks/useScopeConfigActions";

import { Divider, TextField, Typography } from "@mui/material";

import { getPluginKeyFromModuleKey } from "../utils/pluginKeys";
import {
  PLUGIN_MANIFEST_PATH,
  canOverridePluginUrl,
  normalizePluginUrl,
  selectDeclaredPluginItems,
} from "../utils/selectPlugins";

// Block of a plugin module's page in the Configuration dialog: the address
// of the web app embedded in the module, for the opened scope. Editable
// when the org appConfig allows it for this plugin (`allowUrlOverride`), and
// always when the PWA runs on a local dev host; the org's own address is
// shown otherwise.
export default function SectionPluginUrlConfig({ moduleKey }) {
  // strings

  const scopeW = useScopeWording();
  const titleS = "Application intégrée";
  const labelS = "Adresse de l'application";
  const helperS = `Page affichée dans le module pour ${scopeW.this}. Son manifeste est lu à côté (${PLUGIN_MANIFEST_PATH}). Vide : adresse de l'organisation.`;
  const lockedS = "Adresse fixée par la configuration de l'organisation.";
  const invalidS =
    "Adresse invalide : elle doit commencer par http:// ou https://.";

  // data

  const pluginKey = getPluginKeyFromModuleKey(moduleKey);
  const plugin = useSelector((s) =>
    selectDeclaredPluginItems(s).find((item) => item.key === pluginKey)
  );
  const urlsByKey = useSelector(selectPluginUrlsByKey);
  const { setPluginUrl } = useScopeConfigActions();

  // state — edited locally, committed on blur / Enter

  const override = urlsByKey[pluginKey] ?? "";
  const [draft, setDraft] = useState(override);

  useEffect(() => {
    setDraft(override);
  }, [pluginKey, override]);

  // helpers

  const editable = canOverridePluginUrl(plugin);
  const trimmed = draft.trim();
  const invalid = Boolean(trimmed) && !normalizePluginUrl(trimmed);

  // handlers

  function handleCommit() {
    if (invalid || trimmed === override) return;
    setPluginUrl(pluginKey, trimmed);
  }

  // render

  if (!plugin) return null;

  return (
    <>
      <Divider sx={{ my: 2 }} />

      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        {titleS}
      </Typography>

      <TextField
        fullWidth
        size="small"
        label={labelS}
        placeholder={plugin.url}
        value={editable ? draft : (plugin.url ?? "")}
        disabled={!editable}
        error={invalid}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") e.target.blur();
        }}
        helperText={invalid ? invalidS : editable ? helperS : lockedS}
        slotProps={{ inputLabel: { shrink: true } }}
      />
    </>
  );
}
