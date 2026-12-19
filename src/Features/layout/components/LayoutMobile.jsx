import { useEffect } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setCompactLayout, setPhonePanel } from "../layoutSlice";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

import useSyncLegendWithModule from "Features/legend/hooks/useSyncLegendWithModule";
import useInitViewerModuleOnScopeOpen from "Features/viewers/hooks/useInitViewerModuleOnScopeOpen";
import useLandingViewerModuleOnScopeOpen from "Features/viewers/hooks/useLandingViewerModuleOnScopeOpen";
import useEnsureEnabledModule from "Features/viewers/hooks/useEnsureEnabledModule";

import { Box } from "@mui/material";

import BoxFlexV from "./BoxFlexV";
import TopBarMobile from "./TopBarMobile";
import SectionViewer from "./SectionViewer";
import DrawerPhone from "./DrawerPhone";
import PanelMenuPhone from "./PanelMenuPhone";
import SectionReadOnlyScopeInBottomBar from "Features/scopes/components/SectionReadOnlyScopeInBottomBar";
import PanelSelectionProperties from "Features/selection/components/PanelSelectionProperties";

import {
  EDITOR_FLOATING_PANELS_HOST_ID,
  EDITOR_FLOATING_PANELS_Z_INDEX,
} from "../constants/editorFloatingPanelsHost";

// Phone layout (portrait and landscape): the editor takes the whole screen
// under a thin top bar. No module band, no docked side panel: the modules and
// the selection properties open as drawers, the commands float over the
// editor (CommandsToolbarPhone, rendered by SectionViewer). The safe-area
// paddings keep the chrome off the notch / home indicator in both
// orientations.
export default function LayoutMobile() {
  const dispatch = useDispatch();

  // strings

  const menuS = "Menu";
  const propertiesS = "Propriétés";

  // data

  const phonePanel = useSelector((s) => s.layout.phonePanel);
  const pdfEditorOpen = useSelector(selectPdfEditorOpen);

  // Same module lifecycle as the desktop layout (see LayoutDesktop).
  useSyncLegendWithModule();
  useInitViewerModuleOnScopeOpen();
  useLandingViewerModuleOnScopeOpen();
  useEnsureEnabledModule();

  // effects

  // A phone always is a compact layout: the docked drawers and the side
  // floating panels of the editors stay away.
  useEffect(() => {
    dispatch(setCompactLayout(true));
    return () => {
      dispatch(setCompactLayout(false));
      dispatch(setPhonePanel(null));
    };
  }, [dispatch]);

  // handlers

  function handleClosePanel() {
    dispatch(setPhonePanel(null));
  }

  // render

  return (
    <BoxFlexV
      sx={{
        position: "relative",
        bgcolor: "white",
        pt: "env(safe-area-inset-top)",
        pl: "env(safe-area-inset-left)",
        pr: "env(safe-area-inset-right)",
        pb: "env(safe-area-inset-bottom)",
        boxSizing: "border-box",
      }}
    >
      <TopBarMobile />
      <Box
        sx={{
          display: "flex",
          width: 1,
          flexGrow: 1,
          minHeight: 0,
          position: "relative",
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0, position: "relative" }}>
          <SectionViewer />
        </Box>
      </Box>
      <SectionReadOnlyScopeInBottomBar />
      {/* Host of the editors' floating panels (PortalEditorFloatingPanels). */}
      <Box
        id={EDITOR_FLOATING_PANELS_HOST_ID}
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: EDITOR_FLOATING_PANELS_Z_INDEX,
          display: pdfEditorOpen ? "none" : "block",
          pointerEvents: "none",
        }}
      />
      <DrawerPhone
        open={phonePanel === "MENU"}
        onClose={handleClosePanel}
        title={menuS}
      >
        <PanelMenuPhone />
      </DrawerPhone>
      <DrawerPhone
        open={phonePanel === "PROPERTIES"}
        onClose={handleClosePanel}
        title={propertiesS}
      >
        {phonePanel === "PROPERTIES" && <PanelSelectionProperties />}
      </DrawerPhone>
    </BoxFlexV>
  );
}
