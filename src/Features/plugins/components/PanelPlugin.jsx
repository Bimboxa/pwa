import { useDispatch } from "react-redux";

import { setModuleEditorKey } from "Features/viewers/viewersSlice";

import { Box, IconButton, Tooltip } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { OpenInFull } from "@mui/icons-material";

import commentsDarkTheme from "Features/comments/commentsDarkTheme";

import LeftDrawerPanelHeader from "Features/leftPanel/components/LeftDrawerPanelHeader";

import PluginFrame from "./PluginFrame";

import {
  PLUGIN_MAIN_EDITOR_KEY,
  getPluginModuleKey,
} from "../utils/pluginKeys";

// Left drawer of a plugin module: the plugin's "panel" surface, docked
// beside the plan so the drawing keeps most of the screen. The header button
// switches to the plugin's full-screen page. The header is in the app's dark
// look, like the plugin's own page below it: the dock reads as one panel.
export default function PanelPlugin({ plugin, manifest }) {
  const dispatch = useDispatch();

  // strings

  const expandS = "Afficher en plein écran";

  // handlers

  function handleExpand() {
    dispatch(
      setModuleEditorKey({
        moduleKey: getPluginModuleKey(plugin.key),
        editorKey: PLUGIN_MAIN_EDITOR_KEY,
      })
    );
  }

  // render

  return (
    <Box
      sx={{ height: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
    >
      <ThemeProvider theme={commentsDarkTheme}>
        <Box sx={{ bgcolor: "background.default", color: "text.primary" }}>
          <LeftDrawerPanelHeader
            title={plugin.label ?? plugin.key}
            actions={
              <Tooltip title={expandS}>
                <IconButton
                  size="small"
                  onClick={handleExpand}
                  sx={{ color: "text.secondary" }}
                >
                  <OpenInFull sx={{ fontSize: 14 }} />
                </IconButton>
              </Tooltip>
            }
          />
        </Box>
      </ThemeProvider>
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <PluginFrame
          plugin={plugin}
          surface={{ kind: "panel", url: manifest.panel.url }}
        />
      </Box>
    </Box>
  );
}
