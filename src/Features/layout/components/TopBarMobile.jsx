import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import { setPhonePanel } from "../layoutSlice";

import { Box, IconButton } from "@mui/material";
import { Home, Menu, Tune } from "@mui/icons-material";

import SectionMainBaseMapControls from "Features/baseMaps/components/SectionMainBaseMapControls";

import { TOP_BAR_Z_INDEX } from "../constants/editorFloatingPanelsHost";

const BUTTON_SX = { width: 44, height: 44, flexShrink: 0 };

// Top bar of the phone layout: home, the main base map controls (same
// section as the desktop top bar), the selection properties and the menu
// (modules, save, configuration). The panels open as drawers (LayoutMobile).
export default function TopBarMobile() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // strings

  const homeS = "Accueil";
  const propertiesS = "Propriétés";
  const menuS = "Menu";

  // data

  const height = useSelector((s) => s.layout.topBarHeight);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);

  // render

  return (
    <Box
      sx={{
        width: 1,
        height,
        minHeight: height,
        display: "flex",
        alignItems: "center",
        bgcolor: "white",
        zIndex: TOP_BAR_Z_INDEX,
        borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
      }}
    >
      {!viewerMode && (
        <IconButton
          onClick={() => navigate("/dashboard")}
          aria-label={homeS}
          sx={BUTTON_SX}
        >
          <Home />
        </IconButton>
      )}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "safe center",
          overflowX: "auto",
          overflowY: "hidden",
          whiteSpace: "nowrap",
          // the controls shrink to the bar (the base map name is truncated),
          // and scroll once they cannot shrink any more
          "& > *": { minWidth: 0 },
        }}
      >
        <SectionMainBaseMapControls />
      </Box>
      <IconButton
        onClick={() => dispatch(setPhonePanel("PROPERTIES"))}
        aria-label={propertiesS}
        sx={BUTTON_SX}
      >
        <Tune />
      </IconButton>
      <IconButton
        onClick={() => dispatch(setPhonePanel("MENU"))}
        aria-label={menuS}
        sx={BUTTON_SX}
      >
        <Menu />
      </IconButton>
    </Box>
  );
}
