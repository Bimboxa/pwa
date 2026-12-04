import { useSelector } from "react-redux";

import { Box, Typography } from "@mui/material";

import PluginFrame from "./PluginFrame";

import { getPluginOrigin, selectSelectedPlugin } from "../utils/selectPlugins";

// Main area of a plugin module: the plugin's page, or the reason it cannot
// be displayed.
export default function MainPluginViewer() {
  // strings

  const noScopeS = "Ouvrez un Krto pour utiliser ce module.";
  const invalidUrlS =
    "L'adresse de ce plugin est invalide dans la configuration de l'organisation.";

  // data

  const plugin = useSelector(selectSelectedPlugin);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  // helpers

  let messageS = null;
  if (plugin && !getPluginOrigin(plugin)) messageS = invalidUrlS;
  else if (plugin && !scopeId) messageS = noScopeS;

  // render

  if (!plugin) return null;

  if (messageS)
    return (
      <Box
        sx={{
          width: 1,
          height: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: "background.default",
          p: 3,
        }}
      >
        <Typography color="text.secondary">{messageS}</Typography>
      </Box>
    );

  return <PluginFrame plugin={plugin} />;
}
