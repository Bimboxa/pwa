import { useDispatch, useSelector } from "react-redux";

import { setPhonePanel } from "../layoutSlice";
import { setOpenAppConfig } from "Features/appConfig/appConfigSlice";
import { setViewerReturnContext } from "Features/viewers/viewersSlice";

import useViewers from "Features/viewers/hooks/useViewers";
import useSwitchViewer from "Features/viewers/hooks/useSwitchViewer";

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

// Menu of the phone layout: the modules (the vertical band of the desktop
// layout), the save button and the configuration.
export default function PanelMenuPhone() {
  const dispatch = useDispatch();
  const switchViewer = useSwitchViewer();

  // strings

  const modulesS = "Modules";
  const configurationS = "Configuration";

  // data

  const viewers = useViewers();
  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);

  // handlers

  function handleViewerClick(viewerKey) {
    dispatch(setViewerReturnContext(null));
    switchViewer(viewerKey);
    dispatch(setPhonePanel(null));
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
      {!viewerMode && (
        <>
          <Typography
            variant="caption"
            sx={{ px: 2, pt: 1, color: "text.secondary", fontWeight: 600 }}
          >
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
