import { useDispatch, useSelector } from "react-redux";

import {
  setElevationViewerWidth,
  setPluginToolWidth,
  setResourcesWidth,
  setScan3dWidth,
} from "../rightPanelSlice";

import { Box, Slide } from "@mui/material";

import PanelShower from "Features/shower/components/PanelShower";
import PanelEditorExport from "Features/editorExport/components/PanelEditorExport";
import VerticalMenuRightPanel from "./VerticalMenuRightPanel";
import PanelEditEntity from "Features/entities/components/PanelEditEntity";
import PanelNodeFormat from "Features/mapEditor/components/PanelNodeFormat";
import PanelSelection from "Features/selection/components/PanelSelection";
import PanelEntityZones from "Features/relsZoneEntity/components/PanelEntityZones";
import PanelPdfReport from "Features/pdfReport/components/PanelPdfReport.jsx";
import PanelOpencv from "Features/opencv/components/PanelOpencv.jsx";
import PanelTools from "Features/tools/components/PanelTools";
import PanelMasterProjectPictures from "Features/masterProjectPictures/components/PanelMasterProjectPictures";
import PanelChat from "Features/chat/components/PanelChat";
import PanelSelectionProperties from "Features/selection/components/PanelSelectionProperties";
import PanelAdminEntityModel from "Features/entityModels/components/PanelAdminEntityModel";
import PanelAdminListing from "Features/adminEditor/components/PanelAdminListing";
import PanelAdminEntity from "Features/adminEditor/components/PanelAdminEntity";
import PanelAnnotationsAuto from "Features/annotationsAuto/components/PanelAnnotationsAuto";
import PanelPrint from "Features/print/components/PanelPrint";
import PanelCaptureTool from "Features/mapEditor/components/PanelCaptureTool";
import { CAPTURE_TOOLBAR_WIDTH } from "Features/mapEditor/components/ToolbarCaptureCondensed";
import PanelElevation from "Features/elevation/components/PanelElevation";
import PanelImportAnnotations from "Features/importAnnotations/components/PanelImportAnnotations";
import PanelObjectsLibrary from "Features/objectsLibrary/components/PanelObjectsLibrary";
import PanelLocalLlm from "Features/localLlm/components/PanelLocalLlm";
import PanelAssistantRelay from "Features/assistantRelay/components/PanelAssistantRelay";
import PanelEditorSettings from "Features/settings/components/PanelEditorSettings";
import Scan3dPanelHost from "Features/localScans/components/Scan3dPanelHost";
import PanelResources from "Features/resources/components/PanelResources";
import PanelBaseMapTransforms from "Features/baseMapTransforms/components/PanelBaseMapTransforms";
import PanelOrthophotos from "Features/orthophotos/components/PanelOrthophotos";
import PanelReconstruction3d from "Features/reconstruction3d/components/PanelReconstruction3d";
import PanelNotesAppSync from "Features/notesApp/components/PanelNotesAppSync";
import PanelTutorial from "Features/tutorial/components/PanelTutorial";
import PanelAi from "Features/aiSessions/components/PanelAi";
import PanelPromptIaScope from "Features/promptIaScope/components/PanelPromptIaScope";

import PanelPluginTool from "Features/plugins/components/PanelPluginTool";
import { isPluginToolKey } from "Features/plugins/utils/pluginKeys";

import { VIEWER_MODE_TOOL_KEYS } from "../hooks/useRightPanelTools";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

const PLUGIN_TOOL_DEFAULT_WIDTH = 480;

export default function RightPanelContainer() {
  const dispatch = useDispatch();

  // data

  const selectedKey = useSelector((s) => s.rightPanel.selectedMenuItemKey);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const showCreateBaseMapSection = useSelector(
    (s) => s.mapEditor.showCreateBaseMapSection
  );
  const fixedWidth = useSelector((s) => s.rightPanel.width);
  const elevationViewerWidth = useSelector(
    (s) => s.rightPanel.elevationViewerWidth
  );
  const resourcesWidth = useSelector((s) => s.rightPanel.resourcesWidth);

  // The Élévation viewer and the Ressources panel are resizable (the 3D
  // Maillage panel is a normal fixed-width panel).
  const isElevation = selectedKey === "ELEVATION";
  const isResources = selectedKey === "RESOURCES";
  const isScan = selectedKey === "SCAN_3D";
  const scanWidth = useSelector((s) => s.rightPanel.scan3dWidth);
  // A plugin tool is a third-party page (results, documents…): resizable,
  // one width shared by all of them.
  const isPluginTool = isPluginToolKey(selectedKey);
  const pluginToolWidth = useSelector((s) => s.rightPanel.pluginToolWidth);
  const isResizable = isElevation || isResources || isScan || isPluginTool;

  const viewportWidth =
    typeof window !== "undefined" ? window.innerWidth : 1200;
  const elevationDefaultWidth = Math.round(viewportWidth * 0.5);
  const resourcesDefaultWidth = Math.round(viewportWidth * 0.4);

  // The SETTINGS tool shows the 3D view settings while a 3D editor is
  // displayed — that panel hosts the basemap rotation/translation rows, which
  // need more room than the default fixed width.
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const isThreedSettings =
    selectedKey === "SETTINGS" && isThreedFamilyViewerKey(effectiveViewerKey);

  // The CAPTURE tool has two panel formats: the condensed black band of icon
  // buttons shrinks the drawer to a narrow strip (PanelCaptureTool renders
  // ToolbarCaptureCondensed, which paints its own background).
  const capturePanelCondensed = useSelector(
    (s) => s.mapEditor.capturePanelCondensed
  );
  const isCaptureCondensed = selectedKey === "CAPTURE" && capturePanelCondensed;

  const width = isScan
    ? Math.min(scanWidth, Math.max(280, viewportWidth - 100))
    : isCaptureCondensed
      ? CAPTURE_TOOLBAR_WIDTH
      : isElevation
        ? (elevationViewerWidth ?? elevationDefaultWidth)
        : isResources
          ? (resourcesWidth ?? resourcesDefaultWidth)
          : isPluginTool
            ? (pluginToolWidth ?? PLUGIN_TOOL_DEFAULT_WIDTH)
          : isThreedSettings
            ? 380
            : selectedKey === "IA"
              ? Math.max(fixedWidth, 420)
              : fixedWidth;

  // handlers - resize: each resizable tool updates its own width; the fixed
  // tools keep theirs.

  function handleResizeMouseDown(e) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const maxWidth = Math.max(1000, Math.round(viewportWidth * 0.9));
    function onMove(ev) {
      const next = Math.min(
        Math.max(startWidth + (startX - ev.clientX), 260),
        maxWidth
      );
      dispatch(
        isScan
          ? setScan3dWidth(Math.max(360, Math.min(next, viewportWidth - 100)))
          : isResources
            ? setResourcesWidth(next)
            : isPluginTool
              ? setPluginToolWidth(next)
              : setElevationViewerWidth(next)
      );
    }
    function onUp() {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    document.body.style.cursor = "ew-resize";
  }

  // helper - the open panel floats over the viewer, so it would mask the
  // fullscreen create-baseMap section; keep it closed while that section shows.

  // Shared viewer link: only "Capture" / "Export" panels open. Guarded here
  // too so a programmatically opened panel never slides in for a frame before
  // VerticalMenuRightPanel's auto-close effect resets the key.
  const viewerModeBlocked =
    viewerMode &&
    Boolean(selectedKey) &&
    !VIEWER_MODE_TOOL_KEYS.has(selectedKey);

  const openPanel =
    Boolean(selectedKey) && !showCreateBaseMapSection && !viewerModeBlocked;

  return (
    <Box
      sx={{ display: "flex", minHeight: 0, minWidth: 0, position: "relative" }}
    >
      {/* Open panel renders as an overlay drawer (right: 100% anchors it flush to
          the left of the band, floating over the viewer) so opening/closing it
          never changes the viewer's pixel size — avoids zoom/pan jumps. */}
      <Slide direction="left" in={openPanel} mountOnEnter unmountOnExit>
        <Box
          sx={{
            position: "absolute",
            right: "100%",
            top: 0,
            bottom: 0,
            width,
            minWidth: 0,
            bgcolor: "background.default",
            zIndex: 200,
            display: "flex",
            flexDirection: "column",
            borderLeft: (theme) => `1px solid ${theme.palette.divider}`,
            boxShadow: 3,
            // the capture tool switches between its two formats in place
            transition: "width 0.15s ease",
          }}
        >
          {/* resize handle on the left frontier — shown for the resizable
              tools (Élévation, Ressources); each keeps its own width */}
          {isResizable && (
            <Box
              onMouseDown={handleResizeMouseDown}
              sx={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: 8,
                cursor: "ew-resize",
                zIndex: 250,
                "&:hover": { bgcolor: "primary.main", opacity: 0.3 },
              }}
            />
          )}

          {selectedKey === "SHOWER" && <PanelShower />}
          {selectedKey === "EDITOR_EXPORT" && <PanelEditorExport />}
          {/* EXPORT merged into PRINT panel */}
          {/* {selectedKey === "ANNOTATION_FORMAT" && <PanelAnnotationFormat />} */}
          {selectedKey === "NODE_FORMAT" && <PanelNodeFormat />}
          {selectedKey === "ENTITY" && (
            <PanelEditEntity showCloseButton={false} />
          )}
          {selectedKey === "SELECTION" && <PanelSelection />}
          {selectedKey === "SELECTION_PROPERTIES" && (
            <PanelSelectionProperties />
          )}
          {selectedKey === "ENTITY_ZONES" && <PanelEntityZones />}
          {selectedKey === "PDF_REPORT" && <PanelPdfReport />}
          {selectedKey === "OPENCV" && <PanelOpencv />}
          {selectedKey === "MASTER_PROJECT_PICTURES" && (
            <PanelMasterProjectPictures />
          )}
          {selectedKey === "TOOLS" && <PanelTools />}
          {selectedKey === "TUTORIAL" && <PanelTutorial />}
          {selectedKey === "CHAT" && <PanelChat />}
          {selectedKey === "ADMIN_MODEL" && <PanelAdminEntityModel />}
          {selectedKey === "ADMIN_LISTING" && <PanelAdminListing />}
          {selectedKey === "ADMIN_ENTITY" && <PanelAdminEntity />}
          {selectedKey === "ANNOTATIONS_AUTO" && <PanelAnnotationsAuto />}
          {selectedKey === "PRINT" && <PanelPrint />}
          {selectedKey === "CAPTURE" && <PanelCaptureTool />}
          {selectedKey === "ELEVATION" && <PanelElevation />}
          {selectedKey === "IMPORT_ANNOTATIONS" && <PanelImportAnnotations />}
          {selectedKey === "SCAN_3D" && <Scan3dPanelHost />}
          {selectedKey === "RESOURCES" && <PanelResources />}
          {selectedKey === "OBJECTS_LIBRARY" && <PanelObjectsLibrary />}
          {selectedKey === "LOCAL_LLM" && <PanelLocalLlm />}
          {selectedKey === "SETTINGS" && <PanelEditorSettings />}
          {selectedKey === "BASE_MAP_TRANSFORMS" && <PanelBaseMapTransforms />}
          {selectedKey === "ORTHOPHOTOS" && <PanelOrthophotos />}
          {selectedKey === "RECONSTRUCTION_3D" && <PanelReconstruction3d />}
          {selectedKey === "NOTES_APP_SYNC" && <PanelNotesAppSync />}
          {selectedKey === "ASSISTANT_RELAY" && <PanelAssistantRelay />}
          {selectedKey === "PROMPT_IA_SCOPE" && <PanelPromptIaScope />}
          {selectedKey === "IA" && <PanelAi />}
          {isPluginToolKey(selectedKey) && (
            <PanelPluginTool toolKey={selectedKey} />
          )}
        </Box>
      </Slide>

      {/* The band stays visually on top of the overlay drawer (which slides out
          from behind it), so it needs a higher z-index than the panel above. */}
      <Box
        sx={{
          position: "relative",
          zIndex: 300,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <VerticalMenuRightPanel />
      </Box>
    </Box>
  );
}
