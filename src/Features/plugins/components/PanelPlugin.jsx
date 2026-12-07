import { useDispatch } from "react-redux";

import { setModuleEditorKey } from "Features/viewers/viewersSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";

import { Box, Button, IconButton, Tooltip } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { ChevronRight, OpenInFull } from "@mui/icons-material";

import commentsDarkTheme from "Features/comments/commentsDarkTheme";

import LeftDrawerPanelHeader from "Features/leftPanel/components/LeftDrawerPanelHeader";

import PluginFrame from "./PluginFrame";

import {
  PLUGIN_MAIN_EDITOR_KEY,
  getPluginModuleKey,
  getPluginToolKey,
} from "../utils/pluginKeys";

// Left drawer of a plugin module: the plugin's "panel" surface, docked
// beside the plan so the drawing keeps most of the screen. The header button
// switches to the plugin's full-screen page. The header is in the app's dark
// look, like the plugin's own page below it: the dock reads as one panel.
// The plugin's tools (e.g. its results) sit on the other side of the plan,
// in the right panel: the header carries one button per tool to open it.
export default function PanelPlugin({ plugin, manifest }) {
  const dispatch = useDispatch();

  // strings

  const expandS = "Afficher en plein écran";

  // data

  const tools = manifest.tools ?? [];

  // handlers

  function handleOpenTool(tool) {
    dispatch(setSelectedMenuItemKey(getPluginToolKey(plugin.key, tool.key)));
  }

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
              <>
                {tools.map((tool) => (
                  <Button
                    key={tool.key}
                    size="small"
                    variant="contained"
                    color="secondary"
                    disableElevation
                    endIcon={<ChevronRight />}
                    onClick={() => handleOpenTool(tool)}
                    sx={{ py: 0, minWidth: 0, whiteSpace: "nowrap" }}
                  >
                    {tool.label}
                  </Button>
                ))}
                <Tooltip title={expandS}>
                  <IconButton
                    size="small"
                    onClick={handleExpand}
                    sx={{ color: "text.secondary" }}
                  >
                    <OpenInFull sx={{ fontSize: 14 }} />
                  </IconButton>
                </Tooltip>
              </>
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
