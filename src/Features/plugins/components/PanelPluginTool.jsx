import { Box, Typography } from "@mui/material";

import PluginFrame from "./PluginFrame";

import useEnabledPlugins from "../hooks/useEnabledPlugins";
import { parsePluginToolKey } from "../utils/pluginKeys";

// Right-panel tool contributed by a plugin (key "PLUGIN_TOOL:<plugin>:<tool>"):
// the tool surface of its manifest, under a Krto header.
export default function PanelPluginTool({ toolKey }) {
  // data

  const enabledPlugins = useEnabledPlugins();

  // helpers

  const parsed = parsePluginToolKey(toolKey);
  const entry = enabledPlugins.find((e) => e.plugin.key === parsed?.pluginKey);
  const tool = entry?.manifest?.tools.find((t) => t.key === parsed?.toolKey);

  // render

  if (!tool) return null;

  return (
    <Box
      sx={{
        height: 1,
        width: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
      }}
    >
      <Box
        sx={{
          px: 2,
          minHeight: 44,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {tool.label}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {entry.plugin.label ?? entry.plugin.key}
        </Typography>
      </Box>
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <PluginFrame
          plugin={entry.plugin}
          surface={{ kind: "tool", key: tool.key, url: tool.url }}
        />
      </Box>
    </Box>
  );
}
