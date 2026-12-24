import { useSelector } from "react-redux";

import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

import { Box } from "@mui/material";

import BoxFlexV from "./BoxFlexV";

import TopBarDesktop from "./TopBarDesktop";
import SectionViewer from "./SectionViewer";
import BottomBarDesktop from "./BottomBarDesktop";
import {
  EDITOR_FLOATING_PANELS_HOST_ID,
  EDITOR_FLOATING_PANELS_Z_INDEX,
} from "../constants/editorFloatingPanelsHost";
import LeftPanel from "Features/leftPanel/components/LeftPanel";

import RightPanelContainer from "Features/rightPanel/components/RightPanelContainer";
import VerticalMenuViewers from "Features/viewers/components/VerticalMenuViewers";

import useViewerSwitchHotkeys from "Features/viewers/hooks/useViewerSwitchHotkeys";
import useSyncLegendWithModule from "Features/legend/hooks/useSyncLegendWithModule";
import useToggleThreedViewerHotkey from "Features/viewers/hooks/useToggleThreedViewerHotkey";
import useRightPanelToolHotkeys from "Features/rightPanel/hooks/useRightPanelToolHotkeys";
import useInitViewerModuleOnScopeOpen from "Features/viewers/hooks/useInitViewerModuleOnScopeOpen";
import useLandingViewerModuleOnScopeOpen from "Features/viewers/hooks/useLandingViewerModuleOnScopeOpen";
import useResetViewTogglesOnEmptyScope from "Features/viewers/hooks/useResetViewTogglesOnEmptyScope";
import useEnsureEnabledModule from "Features/viewers/hooks/useEnsureEnabledModule";
import useAutoCompactLayout from "../hooks/useAutoCompactLayout";

export default function LayoutDesktop() {
  // Shared viewer link (?mode=viewer): the module band is hidden, the
  // recipient stays on the Viewer module.
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  // The PDF editor covers the editors: their floating panels (stacked above
  // it) are hidden while it is open.
  const pdfEditorOpen = useSelector(selectPdfEditorOpen);

  // hotkeys — switch module (Ctrl+D = Dessin, Ctrl+F = Fonds de plan…).
  // Mounted here (not in VerticalMenuViewers) so they do not depend on the
  // band's rendering.
  useViewerSwitchHotkeys();
  // default legend of the editors per module (a business objects module
  // shows the legend of its selected listing)
  useSyncLegendWithModule();
  // "T" — toggle the 2D/3D editor inside the current module. Mounted here
  // (not in ButtonToggleThreedViewer) since the button is conditional.
  useToggleThreedViewerHotkey();
  // Right-panel tool shortcuts (N = Élévation, B = Banque d'objets). Mounted at
  // layout level too, so they work in every module the tool is available in.
  useRightPanelToolHotkeys();
  // Scope-open seeding of the Viewer module's 3D visibility (images off,
  // annotations of every annotated baseMap on).
  useInitViewerModuleOnScopeOpen();
  // Scope-open landing on a module (default module for an editable scope,
  // Scope module for a read-only one, Dessin for a freshly created scope).
  // Skipped on refresh / same-scope reopen, where the persisted module/editor
  // context is restored, and on a top-bar scope switch, which keeps the
  // current module.
  useLandingViewerModuleOnScopeOpen();
  // A scope started without any base map starts with every display toggle
  // off (annotations panel, grid, figure...). After the landing: its effects
  // seed the popper flag first.
  useResetViewTogglesOnEmptyScope();
  // Falls back to an enabled module when the selected one gets disabled from
  // the Configuration dialog (or was restored disabled at boot).
  useEnsureEnabledModule();
  // Narrow window: only the editor is displayed (no modules band, no side
  // panels; the floating panels are hidden and the commands toolbar is reduced
  // to its small screen mode from the same flag).
  const compactLayout = useAutoCompactLayout();
  return (
    <BoxFlexV sx={{ position: "relative" }}>
      <TopBarDesktop />
      <Box
        sx={{
          display: "flex",
          width: 1,
          flexGrow: 1,
          minHeight: 0,
          position: "relative",
        }}
      >
        {!viewerMode && !compactLayout && <VerticalMenuViewers />}
        <Box sx={{ display: "flex", width: 1, minWidth: 0, minHeight: 0 }}>
          {!compactLayout && <LeftPanel />}
          <Box sx={{ flex: 1, minWidth: 0, position: "relative" }}>
            <SectionViewer />
          </Box>
          {!compactLayout && <RightPanelContainer />}
        </Box>
      </Box>
      <BottomBarDesktop />
      {/* Host of the editors' floating panels (PortalEditorFloatingPanels):
          above the top bar, under the panels sliding over the editors. */}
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
    </BoxFlexV>
  );
}
