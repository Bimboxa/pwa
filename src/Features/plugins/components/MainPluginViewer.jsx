import { useDispatch, useSelector } from "react-redux";

import useScopeWording from "Features/scopes/hooks/useScopeWording";
import { setModuleEditorKey } from "Features/viewers/viewersSlice";

import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { CloseFullscreen } from "@mui/icons-material";

import commentsDarkTheme from "Features/comments/commentsDarkTheme";

import LeftDrawerPanelHeader from "Features/leftPanel/components/LeftDrawerPanelHeader";

import PluginFrame from "./PluginFrame";

import usePluginManifests from "../hooks/usePluginManifests";
import { getPluginModuleKey } from "../utils/pluginKeys";
import { getPluginOrigin, selectSelectedPlugin } from "../utils/selectPlugins";

// Main area of a plugin module displayed full screen: the plugin's "main"
// surface (its `url` page without a manifest), or the reason it cannot be
// displayed. With a "panel" surface, the same dark header as the docked panel
// (PanelPlugin) carries the button that brings the plan back.
export default function MainPluginViewer() {
  const dispatch = useDispatch();

  // strings

  const scopeW = useScopeWording();
  const noScopeS = `Ouvrez ${scopeW.a} pour utiliser ce module.`;
  const invalidUrlS =
    "L'adresse de ce plugin est invalide dans la configuration de l'organisation.";
  const collapseS = "Revenir au plan";

  // data

  const plugin = useSelector(selectSelectedPlugin);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const manifests = usePluginManifests();

  // helpers

  const manifest = plugin ? manifests[plugin.key] : null;

  let messageS = null;
  if (plugin && !getPluginOrigin(plugin)) messageS = invalidUrlS;
  else if (plugin && !scopeId) messageS = noScopeS;

  // handlers

  function handleCollapse() {
    dispatch(
      setModuleEditorKey({
        moduleKey: getPluginModuleKey(plugin.key),
        editorKey: "MAP",
      })
    );
  }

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

  return (
    <Box sx={{ width: 1, height: 1, display: "flex", flexDirection: "column" }}>
      {manifest?.panel && (
        <ThemeProvider theme={commentsDarkTheme}>
          <Box sx={{ bgcolor: "background.default", color: "text.primary" }}>
            <LeftDrawerPanelHeader
              title={plugin.label ?? plugin.key}
              actions={
                <Tooltip title={collapseS}>
                  <IconButton
                    size="small"
                    onClick={handleCollapse}
                    sx={{ color: "text.secondary" }}
                  >
                    <CloseFullscreen sx={{ fontSize: 14 }} />
                  </IconButton>
                </Tooltip>
              }
            />
          </Box>
        </ThemeProvider>
      )}
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <PluginFrame
          plugin={plugin}
          surface={{ kind: "main", url: manifest?.main?.url ?? plugin.url }}
        />
      </Box>
    </Box>
  );
}
