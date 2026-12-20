import { useDispatch, useSelector } from "react-redux";

import { setPhonePanel } from "../layoutSlice";
import { setOpenAppConfig } from "Features/appConfig/appConfigSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { setViewerReturnContext } from "Features/viewers/viewersSlice";

import useViewers from "Features/viewers/hooks/useViewers";
import useSwitchViewer from "Features/viewers/hooks/useSwitchViewer";
import useRightPanelTools from "Features/rightPanel/hooks/useRightPanelTools";

import {
  Box,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
} from "@mui/material";
import { Tune } from "@mui/icons-material";

import ButtonSaveScope from "Features/remoteScopeConfigurations/components/ButtonSaveScope";

// Tools left out of the menu: the selection properties have their own button
// in the top bar (TopBarMobile).
const HIDDEN_TOOL_KEYS = new Set(["SELECTION_PROPERTIES"]);

const CAPTION_SX = { px: 2, pt: 1, color: "text.secondary", fontWeight: 600 };

// Menu of the phone layout: the save button, the tools of the module (the
// right band of the desktop layout), the modules (its left band) and the
// configuration. A tool opens as a sheet (LayoutMobile), the Capture tool as
// a band floating over the editor.
export default function PanelMenuPhone() {
  const dispatch = useDispatch();
  const switchViewer = useSwitchViewer();

  // strings

  const modulesS = "Modules";
  const toolsS = "Outils";
  const configurationS = "Configuration";

  // data

  const viewers = useViewers();
  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const { menuItems } = useRightPanelTools();
  const selectedToolKey = useSelector((s) => s.rightPanel.selectedMenuItemKey);

  // helpers

  const tools = menuItems.filter(
    (tool) => tool.type !== "divider" && !HIDDEN_TOOL_KEYS.has(tool.key)
  );

  // handlers

  function handleViewerClick(viewerKey) {
    dispatch(setViewerReturnContext(null));
    switchViewer(viewerKey);
    dispatch(setPhonePanel(null));
  }

  function handleToolClick(toolKey) {
    dispatch(setSelectedMenuItemKey(toolKey));
    // the Capture tool floats over the editor, the others open as a sheet
    dispatch(setPhonePanel(toolKey === "CAPTURE" ? null : "TOOL"));
  }

  function handleConfigurationClick() {
    dispatch(setPhonePanel(null));
    dispatch(setOpenAppConfig(true));
  }

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", pb: 2 }}>
      <Box sx={{ px: 2, py: 1.5 }}>
        <ButtonSaveScope />
      </Box>
      {tools.length > 0 && (
        <>
          <Typography variant="caption" sx={CAPTION_SX}>
            {toolsS}
          </Typography>
          <List>
            {tools.map((tool) => (
              <ListItemButton
                key={tool.key}
                selected={tool.key === selectedToolKey}
                onClick={() => handleToolClick(tool.key)}
                sx={{ minHeight: 48 }}
              >
                <ListItemIcon sx={{ minWidth: 40 }}>{tool.icon}</ListItemIcon>
                <ListItemText primary={tool.label} />
              </ListItemButton>
            ))}
          </List>
        </>
      )}
      {!viewerMode && (
        <>
          <Typography variant="caption" sx={CAPTION_SX}>
            {modulesS}
          </Typography>
          <List>
            {viewers.map((viewer) => (
              <ListItemButton
                key={viewer.key}
                selected={viewer.key === selectedViewerKey}
                onClick={() => handleViewerClick(viewer.key)}
                sx={{ minHeight: 48 }}
              >
                <ListItemIcon sx={{ minWidth: 40, fontSize: 22 }}>
                  {viewer.icon}
                </ListItemIcon>
                <ListItemText primary={viewer.label ?? viewer.shortLabel} />
              </ListItemButton>
            ))}
            <ListItemButton
              onClick={handleConfigurationClick}
              sx={{ minHeight: 48 }}
            >
              <ListItemIcon sx={{ minWidth: 40 }}>
                <Tune />
              </ListItemIcon>
              <ListItemText primary={configurationS} />
            </ListItemButton>
          </List>
        </>
      )}
    </Box>
  );
}
