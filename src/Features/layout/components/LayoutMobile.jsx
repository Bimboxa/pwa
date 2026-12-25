import { useEffect } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setCompactLayout, setPhonePanel } from "../layoutSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

import useSyncLegendWithModule from "Features/legend/hooks/useSyncLegendWithModule";
import useInitViewerModuleOnScopeOpen from "Features/viewers/hooks/useInitViewerModuleOnScopeOpen";
import useLandingViewerModuleOnScopeOpen from "Features/viewers/hooks/useLandingViewerModuleOnScopeOpen";
import useEnsureEnabledModule from "Features/viewers/hooks/useEnsureEnabledModule";
import useRightPanelTools from "Features/rightPanel/hooks/useRightPanelTools";
import useCloseUnavailableRightPanelTool from "Features/rightPanel/hooks/useCloseUnavailableRightPanelTool";

import { Box } from "@mui/material";

import BoxFlexV from "./BoxFlexV";
import TopBarMobile from "./TopBarMobile";
import SectionViewer from "./SectionViewer";
import DrawerPhone from "./DrawerPhone";
import PanelMenuPhone from "./PanelMenuPhone";
import SectionReadOnlyScopeInBottomBar from "Features/scopes/components/SectionReadOnlyScopeInBottomBar";
import PanelSelectionProperties from "Features/selection/components/PanelSelectionProperties";
import RightPanelContent from "Features/rightPanel/components/RightPanelContent";
import PanelCaptureTool from "Features/mapEditor/components/PanelCaptureTool";

import useIsLandscape from "../hooks/useIsLandscape";

import {
  CAPTURE_TOP_BAR_HOST_ID,
  EDITOR_FLOATING_PANELS_HOST_ID,
  EDITOR_FLOATING_PANELS_Z_INDEX,
  TOP_BAR_Z_INDEX,
} from "../constants/editorFloatingPanelsHost";

// Phone layout (portrait and landscape): the editor takes the whole screen
// under a thin top bar. No module band, no docked side panel: the modules,
// the tools (the right band of the desktop layout, listed in the menu) and
// the selection properties open as drawers, the commands float over the
// editor (CommandsToolbarPhone, rendered by SectionViewer). The Capture tool
// is the exception: its frame must stay whole, so nothing floats over the
// editor then — the top bar gives way to the capture bar (title, export,
// quit: ButtonSaveCapture, through CAPTURE_TOP_BAR_HOST_ID) and the options
// band docks beside the editor (PanelCaptureTool, phone format: under it in
// portrait, on its left in landscape). The safe-area
// paddings keep the chrome off the notch / home indicator in both
// orientations.
export default function LayoutMobile() {
  const dispatch = useDispatch();

  // strings

  const menuS = "Menu";
  const propertiesS = "Propriétés";
  const toolS = "Outil";

  // data

  const phonePanel = useSelector((s) => s.layout.phonePanel);
  const pdfEditorOpen = useSelector(selectPdfEditorOpen);
  // Tool picked in the menu (PanelMenuPhone). Only the Capture tool and the
  // "TOOL" drawer show it: the keys set by the editors themselves (e.g.
  // "Propriétés" on a selection) open nothing on a phone.
  const selectedToolKey = useSelector((s) => s.rightPanel.selectedMenuItemKey);
  const { toolsByKey } = useRightPanelTools();
  const topBarHeight = useSelector((s) => s.layout.topBarHeight);
  const isLandscape = useIsLandscape();

  // Same module lifecycle as the desktop layout (see LayoutDesktop).
  useSyncLegendWithModule();
  useInitViewerModuleOnScopeOpen();
  useLandingViewerModuleOnScopeOpen();
  useEnsureEnabledModule();
  // A tool left open is closed when the module no longer offers it.
  useCloseUnavailableRightPanelTool(toolsByKey);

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

  // helpers

  const captureToolOpen = selectedToolKey === "CAPTURE";
  const toolDrawerOpen =
    phonePanel === "TOOL" && Boolean(selectedToolKey) && !captureToolOpen;

  // handlers

  function handleClosePanel() {
    dispatch(setPhonePanel(null));
  }

  function handleCloseTool() {
    dispatch(setPhonePanel(null));
    dispatch(setSelectedMenuItemKey(null));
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
      {captureToolOpen ? (
        <Box
          id={CAPTURE_TOP_BAR_HOST_ID}
          sx={{
            width: 1,
            minHeight: topBarHeight,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            bgcolor: "white",
            zIndex: TOP_BAR_Z_INDEX,
            borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
          }}
        />
      ) : (
        <TopBarMobile />
      )}
      {/* Capture tool: the options band docks beside the editor (placed
          with `order`, so that a rotation does not remount it). */}
      <Box
        sx={{
          display: "flex",
          flexDirection: captureToolOpen && !isLandscape ? "column" : "row",
          width: 1,
          flexGrow: 1,
          minHeight: 0,
          position: "relative",
        }}
      >
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            position: "relative",
            order: 1,
          }}
        >
          <SectionViewer />
        </Box>
        {captureToolOpen && <PanelCaptureTool phone />}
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
      <DrawerPhone
        open={toolDrawerOpen}
        onClose={handleCloseTool}
        title={toolsByKey[selectedToolKey]?.label ?? toolS}
      >
        {toolDrawerOpen && <RightPanelContent selectedKey={selectedToolKey} />}
      </DrawerPhone>
    </BoxFlexV>
  );
}
