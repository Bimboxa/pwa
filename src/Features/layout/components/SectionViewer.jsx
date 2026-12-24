import { useRef } from "react";
import { useSelector } from "react-redux";

import BoxCenter from "./BoxCenter";
import BoxFlexVStretch from "./BoxFlexVStretch";
import PanelShowable from "./PanelShowable";
import CommandsToolbarPhone from "Features/commandsToolbar/components/CommandsToolbarPhone";
import MainMapEditorV2 from "Features/mapEditor/components/MainMapEditorV2";
import MainMapEditorV3 from "Features/mapEditor/components/MainMapEditorV3";
import MainThreedEditor from "Features/threedEditor/components/MainThreedEditor";
import MainLeafletEditor from "Features/leafletEditor/components/MainLeafletEditor";
import TableViewer from "Features/tables/components/ViewerTable";
import MainPortfolioEditor from "Features/portfolioEditor/components/MainPortfolioEditor";
import MainBaseMapViewer from "Features/baseMapEditor/components/MainBaseMapViewer";
import ZoningsTree from "Features/zonings/components/ZoningsTree";
import PanelBusinessObjectsByType from "Features/businessObjects/components/PanelBusinessObjectsByType";
import { getBusinessObjectTypeKeyFromModuleKey } from "Features/businessObjects/utils/businessObjectModuleKeys";
import PanelBaseMaps from "Features/baseMapEditor/components/PanelBaseMaps";
import PanelPlanningBottom from "Features/planning/components/PanelPlanningBottom";
import ViewerAdmin from "Features/adminEditor/components/ViewerAdmin";
import MainPluginViewer from "Features/plugins/components/MainPluginViewer";
import PanelPlugin from "Features/plugins/components/PanelPlugin";
import PluginsRuntime from "Features/plugins/components/PluginsRuntime";
import usePluginManifests from "Features/plugins/hooks/usePluginManifests";
import { selectSelectedPlugin } from "Features/plugins/utils/selectPlugins";
import { isPluginModuleKey } from "Features/plugins/utils/pluginKeys";
import LeftDrawerPanel from "Features/leftPanel/components/LeftDrawerPanel";
import ScopeGridSheetsController from "Features/listingViewer/components/ScopeGridSheetsController";
import LeftDrawerPanelHeader from "Features/leftPanel/components/LeftDrawerPanelHeader";
import PanelMeshesViewer from "Features/threedMesh/components/PanelMeshesViewer";
import PanelDrawing from "Features/panelDrawing/components/PanelDrawing";
import PanelPhotos from "Features/photos/components/PanelPhotos";
import PanelComments from "Features/comments/components/PanelComments";
import LayerComments from "Features/comments/components/LayerComments";
import LayerOrthophotos from "Features/orthophotos/components/LayerOrthophotos";
import LayerReconstruction3d from "Features/reconstruction3d/components/LayerReconstruction3d";
import PanelViewer from "Features/panelDrawing/components/PanelViewer";
import PanelPovList from "Features/pov/components/PanelPovList";
import ButtonSavePov from "Features/pov/components/ButtonSavePov";
import ButtonCreatePovView from "Features/pov/components/ButtonCreatePovView";
import ButtonSaveCapture from "Features/mapEditor/components/ButtonSaveCapture";
import ToolbarDrawingDraft from "Features/mapEditor/components/ToolbarDrawingDraft";
import ToolbarStartDrawTemplate from "Features/panelDrawing/components/ToolbarStartDrawTemplate";
import AssistantRelayRuntime from "Features/assistantRelay/components/AssistantRelayRuntime";
import AiSessionsRuntime from "Features/aiSessions/components/AiSessionsRuntime";
import LayerCreateBaseMap from "Features/mapEditor/components/LayerCreateBaseMap";
import StartDrawingHint from "Features/mapEditor/components/StartDrawingHint";
import LayerPdfEditor from "Features/pdfEditor/components/LayerPdfEditor";
import CommandsToolbar from "Features/commandsToolbar/components/CommandsToolbar";
import useShowCommandsToolbar from "Features/commandsToolbar/hooks/useShowCommandsToolbar";
import StripPhases from "Features/phasing/components/StripPhases";
import { selectCommandsToolbarDock } from "Features/commandsToolbar/commandsToolbarSlice";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import {
  selectEffectiveViewerKey,
  selectPovFramingActive,
} from "Features/viewers/utils/effectiveViewerKey";
import { selectBaseMapsGridDessinOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridDessin";

import { Box } from "@mui/material";

export default function SectionViewer() {
  // data
  const viewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const legacy = useSelector((s) => s.appConfig.enableMapEditorLegacy);
  const disable3D = useSelector((s) => s.appConfig.disable3D);

  // helpers

  // viewerKey is the selected MODULE; multi-editor modules (Dessin, POV,
  // Viewer, Zones) resolve to the editor they display (the disable3D fallback
  // to MAP is centralized in the selector).
  const isPov = viewerKey === "POINT_OF_VIEW";
  const effectiveKey = useSelector(selectEffectiveViewerKey);
  // The POV capture frame is armed on demand: without it, the module shows the
  // "Créer une vue" button instead of the save bar.
  const povFramingActive = useSelector(selectPovFramingActive);
  // Global Capture tool (hotkey V): its own save bar replaces the POV buttons
  // (mutually exclusive with the POV framing).
  const captureToolActive = useSelector((s) => s.mapEditor.captureToolActive);

  const showMap = effectiveKey === "MAP";
  // THREED and MESHES share the single MainThreedEditor instance (WebGL
  // context kept alive); MESHES adds the mailles drawer next to it.
  const showThreed = isThreedFamilyViewerKey(effectiveKey) && !disable3D;
  const showMeshes = viewerKey === "MESHES" && !disable3D;
  const showLeaflet = viewerKey === "LEAFLET";
  const showTable = viewerKey === "TABLE";
  const showPortfolio = viewerKey === "PORTFOLIO";
  // BASE_MAPS is multi-editor (T toggle): its 2D editor is its own
  // MainMapEditorV3 instance, its 3D editor the shared one. The module's
  // viewer stays MOUNTED (slid off-screen) while the 3D editor is displayed,
  // so the 3D->2D camera sync has a live 2D camera to pose.
  const isBaseMapsModule = viewerKey === "BASE_MAPS";
  const showBaseMaps = effectiveKey === "BASE_MAPS";
  // ZONES is multi-editor (T toggle) and owns no editor of its own: its 2D
  // editor IS the shared map editor above (so `Z` keeps the camera framing),
  // its 3D editor the shared 3D one. Only the zonings drawer is module-specific.
  const isZonesModule = viewerKey === "ZONES";
  // The business-objects modules (one per type of the registry) follow the
  // same multi-editor recipe as ZONES: shared 2D map editor, shared 3D
  // editor, only the objects drawer is module-specific (and type-specific).
  const businessObjectTypeKey =
    getBusinessObjectTypeKeyFromModuleKey(viewerKey);
  // SCOPE is multi-editor (T toggle) and owns no editor of its own: it
  // displays the shared 2D / 3D editors in their PINNED base maps grid mode
  // (selectBaseMapsGridPinned); the scope content is the "Contenu" side of
  // PopperMapListings. The sheets of the grid follow that content selection
  // (ScopeGridSheetsController).
  const isScopeModule = viewerKey === "SCOPE";
  // Dessin module with its base maps grid displayed (2D layer or 3D table):
  // the direct display of the table takes the whole editors area — the
  // docked Dessin panel leaves with the other chrome.
  const dessinGridOpen = useSelector(selectBaseMapsGridDessinOpen);

  // Unified commands toolbar (Features/commandsToolbar): docked TOP / BOTTOM /
  // LEFT it is an in-flow strip of the editors area — the editors shrink —
  // FLOATING it is an absolute layer inside the inner editors box (which it
  // measures to clamp / dock, hence the ref).
  const showCommandsToolbar = useShowCommandsToolbar();
  const commandsToolbarDock = useSelector(selectCommandsToolbarDock);
  // Narrow window: the toolbar is reduced to its small screen commands.
  const compactLayout = useSelector((s) => s.layout.compactLayout);
  const editorsAreaRef = useRef(null);
  // Phone layout: the commands float over the editors (CommandsToolbarPhone),
  // whatever the dock stored for the desktop toolbar.
  const isMobile = useSelector((s) => s.layout.deviceType === "MOBILE");
  const toolbarBefore =
    showCommandsToolbar &&
    !isMobile &&
    (commandsToolbarDock === "TOP" || commandsToolbarDock === "LEFT");
  const toolbarAfter =
    showCommandsToolbar && !isMobile && commandsToolbarDock === "BOTTOM";
  // Toolbar docked at the top: the phases strip goes above it (first row).
  const phasesStripAboveToolbar =
    showCommandsToolbar && !isMobile && commandsToolbarDock === "TOP";
  const toolbarFloating =
    showCommandsToolbar && !isMobile && commandsToolbarDock === "FLOATING";
  const toolbarPhone = showCommandsToolbar && isMobile;
  const showAdmin = viewerKey === "ADMIN";
  // Plugin modules (Features/plugins) follow the multi-editor recipe: the
  // plugin's "panel" surface docked beside the shared editors, or its own
  // page in the whole editors area (effectiveKey is then the module key).
  const showPlugin = isPluginModuleKey(effectiveKey);
  const selectedPlugin = useSelector(selectSelectedPlugin);
  const pluginManifests = usePluginManifests();
  const selectedPluginManifest = selectedPlugin
    ? pluginManifests[selectedPlugin.key]
    : null;
  const showPluginPanel =
    Boolean(selectedPlugin) && !showPlugin && Boolean(selectedPluginManifest?.panel);

  return (
    // overflow hidden clips the sliding POV drawer at the viewer's left edge
    // so it slides under the black viewers band; stretch makes the docked POV
    // drawer fill the full height (same flex-row archi as MainBaseMapViewer).
    <BoxCenter
      sx={{ position: "relative", overflow: "hidden", alignItems: "stretch" }}
    >
      {/* POV drawer: in-flow sibling of the editors area (docked mode shrinks
          the displayed 2D/3D editor, drawer mode slides over it on hover). */}
      {isPov && (
        <LeftDrawerPanel width={300} viewerKey="POINT_OF_VIEW">
          <PanelPovList />
        </LeftDrawerPanel>
      )}

      {/* Dessin module: interactive annotations drawer (listing selector,
          template rows with the split draw button, drawing tools) — took over
          the floating PopperMapListings (#310). Mounted for both editors of
          the module (the module key is unchanged when the 2D/3D toggle swaps
          the displayed editor). The outer guard is load-bearing — in docked
          mode LeftDrawerPanel renders its fixed-width box without checking
          viewerKey. Hidden while the module's base maps grid covers the
          editor (selectBaseMapsGridDessinOpen). */}
      {viewerKey === "MAP" && !dessinGridOpen && (
        <LeftDrawerPanel width={360} viewerKey="MAP">
          <PanelDrawing />
        </LeftDrawerPanel>
      )}

      {/* Photos module: albums drawer (album selector, upload drop zone,
          3-column thumbnail grid, photo detail subview). 2D-only module —
          its single editor is the shared "MAP" instance. The guard is
          load-bearing for the same reason as the Dessin panel. */}
      {viewerKey === "PHOTOS" && (
        <LeftDrawerPanel width={360} viewerKey="PHOTOS">
          <PanelPhotos />
        </LeftDrawerPanel>
      )}

      {/* Comments module: comment listing drawer (listing selector, creation
          commands, comments in reading order). Serves both editors of the
          module; the guard is load-bearing for the same reason. */}
      {viewerKey === "COMMENTS" && (
        <LeftDrawerPanel width={320} viewerKey="COMMENTS">
          <PanelComments />
        </LeftDrawerPanel>
      )}

      {/* Viewer module: read-only drawer — the annotations (every listing of
          the repérage as a collapsible section over its template rows, detail
          subviews shared with the Dessin panel) or the business objects of
          one type, picked with the header toggle. */}
      {viewerKey === "THREED" && (
        <LeftDrawerPanel width={360} viewerKey="THREED">
          <PanelViewer />
        </LeftDrawerPanel>
      )}

      {/* Zonings tree: same in-flow sibling pattern as the POV drawer, so it
          serves both the 2D and the 3D editor of the module. The isZonesModule
          guard is load-bearing — in docked mode LeftDrawerPanel renders its
          fixed-width box without checking viewerKey. */}
      {isZonesModule && (
        <LeftDrawerPanel width={300} viewerKey="ZONES">
          <BoxFlexVStretch sx={{ height: 1 }}>
            <LeftDrawerPanelHeader title="Zones" />
            <BoxFlexVStretch sx={{ overflow: "auto" }}>
              <ZoningsTree />
            </BoxFlexVStretch>
          </BoxFlexVStretch>
        </LeftDrawerPanel>
      )}

      {/* Business objects ("Ouvrages") drawer: listing selector on top, objects
          tree below. Same in-flow sibling pattern as the Zones drawer so it
          serves both editors of the module; the guard is load-bearing for the
          same reason. */}
      {businessObjectTypeKey && (
        <LeftDrawerPanel width={360} viewerKey={viewerKey}>
          <PanelBusinessObjectsByType typeKey={businessObjectTypeKey} />
        </LeftDrawerPanel>
      )}

      {/* Plugin module docked beside the plan: same in-flow sibling pattern
          (the guard is load-bearing for the same reason). */}
      {showPluginPanel && (
        <LeftDrawerPanel
          width={selectedPluginManifest.panel.width}
          viewerKey={viewerKey}
          // resizable by drag, width kept per plugin
          resizeKey={`plugin:${selectedPlugin.key}`}
          // the panel IS the plugin module: shown whatever the dock toggle
          alwaysShown
        >
          <PanelPlugin plugin={selectedPlugin} manifest={selectedPluginManifest} />
        </LeftDrawerPanel>
      )}

      {/* Base maps panel: in-flow sibling of the editors area so it serves
          both the 2D and the 3D editor of the module (same pattern as the
          Zones drawer; the guard is load-bearing for the same reason). The
          panel owns the tree / base map detail subview switching (#312). */}
      {isBaseMapsModule && (
        <LeftDrawerPanel width={360} viewerKey="BASE_MAPS">
          <PanelBaseMaps />
        </LeftDrawerPanel>
      )}

      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          height: 1,
          position: "relative",
          display: "flex",
          flexDirection: commandsToolbarDock === "LEFT" ? "row" : "column",
        }}
      >
        {/* Phases strip (Features/phasing): in flow above the editors, the
        editors shrink. With the commands toolbar docked at the top, the strip
        is the first row and the toolbar sits under it. Without a PHASING
        listing in the scope: null, or its "create a phasing" empty state when
        the Phasage module is enabled (Dessin / Phasage modules). */}
        {phasesStripAboveToolbar && <StripPhases />}
        {toolbarBefore && (
          <CommandsToolbar
            dock={commandsToolbarDock}
            containerRef={editorsAreaRef}
            smallScreen={compactLayout}
          />
        )}
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
        {!phasesStripAboveToolbar && <StripPhases />}
        <Box
          ref={editorsAreaRef}
          sx={{ flex: 1, minWidth: 0, minHeight: 0, position: "relative" }}
        >
          {/* ChatGPT relay: live jobs are applied whether or not the "Assistant
          IA" panel is open (renders nothing). */}
          <AssistantRelayRuntime />
          {/* Plugins enabled for the scope: their background surface keeps
          their results up to date whatever module is displayed. */}
          <PluginsRuntime />
          {/* AI sessions ("Détection auto"): run whether or not the "IA"
          panel is open (renders nothing). */}
          <AiSessionsRuntime />
          {isScopeModule && <ScopeGridSheetsController />}
          <PanelShowable
            show={showMap}
            sx={{ position: "absolute", zIndex: 0 }}
          >
            {legacy ? <MainMapEditorV2 /> : <MainMapEditorV3 />}
          </PanelShowable>
          <PanelShowable
            show={showThreed}
            sx={{ position: "absolute", zIndex: 0 }}
          >
            <Box
              sx={{
                width: 1,
                height: 1,
                display: "flex",
                position: "relative",
                overflow: "hidden",
              }}
            >
              {showMeshes && (
                <LeftDrawerPanel width={280} viewerKey="MESHES">
                  <PanelMeshesViewer />
                </LeftDrawerPanel>
              )}
              <Box sx={{ flex: 1, minWidth: 0, position: "relative" }}>
                <MainThreedEditor />
              </Box>
            </Box>
          </PanelShowable>

          <PanelShowable
            show={showLeaflet}
            sx={{ position: "absolute", zIndex: 0 }}
          >
            {/* <MainLeafletEditor /> */}
          </PanelShowable>

          {showTable && (
            <PanelShowable
              show={showTable}
              sx={{ position: "absolute", zIndex: 0 }}
            >
              <TableViewer />
            </PanelShowable>
          )}

          {showPortfolio && (
            <PanelShowable
              show={showPortfolio}
              sx={{ position: "absolute", zIndex: 0 }}
            >
              <MainPortfolioEditor />
            </PanelShowable>
          )}

          {isBaseMapsModule && (
            <PanelShowable
              show={showBaseMaps}
              sx={{ position: "absolute", zIndex: 0 }}
            >
              <MainBaseMapViewer />
            </PanelShowable>
          )}

          {showAdmin && (
            <PanelShowable
              show={showAdmin}
              sx={{ position: "absolute", zIndex: 0 }}
            >
              <ViewerAdmin />
            </PanelShowable>
          )}

          {showPlugin && (
            <PanelShowable
              show={showPlugin}
              sx={{ position: "absolute", zIndex: 0 }}
            >
              <MainPluginViewer />
            </PanelShowable>
          )}

          {/* Drawing toolbars, floating at the bottom of the displayed editor
          (2D or 3D) and centred on its visible width — not on the full-width
          bottom bar, which the in-flow Dessin panel would offset them from.
          Draft properties + tool variants once a draw is armed; the Dessin
          panel's template tool picker otherwise (null once a draw is armed). */}
          <ToolbarDrawingDraft />
          <ToolbarStartDrawTemplate />

          {/* POV: floating button at the bottom of the displayed editor (replaces
          the 3D bottom toolbar, hidden under POV) — "Créer une vue" while
          browsing, the save bar once the frame is armed. */}
          {isPov &&
            (povFramingActive ? (
              <ButtonSavePov />
            ) : (
              !captureToolActive && <ButtonCreatePovView />
            ))}

          {/* Capture tool: save bar under the frame, in every module (fixed
          positioning — it measures the capture host itself) */}
          {captureToolActive && <ButtonSaveCapture />}

          {/* PLANNING module: time planning overlaying the bottom of the editors
          (the editor keeps its size; see PanelPlanningBottom) */}
          {businessObjectTypeKey === "PLANNING" && <PanelPlanningBottom />}

          {/* Comments (Comments + Viewer modules): pills strip, pins of the
          located comments and floating panel, over the displayed editor
          (renders nothing in the other modules) */}
          <LayerComments />

          {/* Orthophotos: camera stations of an orthomosaic base map and
          floating panel of the selected one, over the displayed 2D editor
          (renders nothing on any other base map) */}
          <LayerOrthophotos />

          {/* 3D reconstruction: floating video / photos player of the base
          map, coupled with the camera of the 3D editor (renders nothing on
          any other base map) */}
          <LayerReconstruction3d />

          {/* PDF editor: layer sliding up over the displayed editor, under the
          right tools panel (opened by the business objects' document links) */}
          <LayerPdfEditor />

          {/* "Create a base map" fullscreen section: overlay of the editors area
          so it shows over the displayed editor, 2D or 3D (the 2D editors
          slide off-screen in 3D). Hosts both triggers (see the component). */}
          <LayerCreateBaseMap />
          {/* Empty base map without any annotations panel: invitation to
          pick a drawing command (desktop toolbar only). */}
          {showCommandsToolbar && !isMobile && !compactLayout && (
            <StartDrawingHint />
          )}
          {toolbarPhone && <CommandsToolbarPhone />}
          {toolbarFloating && (
            <CommandsToolbar
              dock={commandsToolbarDock}
              containerRef={editorsAreaRef}
              smallScreen={compactLayout}
            />
          )}
        </Box>
        </Box>
        {toolbarAfter && (
          <CommandsToolbar
            dock={commandsToolbarDock}
            containerRef={editorsAreaRef}
            smallScreen={compactLayout}
          />
        )}
      </Box>
    </BoxCenter>
  );
}
