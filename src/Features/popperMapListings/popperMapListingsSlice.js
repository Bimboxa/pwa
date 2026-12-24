import { createSlice } from "@reduxjs/toolkit";

import getInitSelectedModuleKey from "Features/init/services/getInitSelectedModuleKey";
import { isBusinessObjectsModuleKey } from "Features/businessObjects/utils/businessObjectModuleKeys";

import { loadListingsDisplayModeFromLocalStorage } from "./services/listingsDisplayModeLocalStorage";

// Display mode of the listings, user preference kept in localStorage
// (COMPACT by default), written back by ToggleListingsDisplayMode.
const initialListingsDisplayMode = loadListingsDisplayModeFromLocalStorage();

// Header toggle of the popper / PanelDrawing: "MESHES" (the mailles list,
// Maillage module with the mailles drawer closed, popper only) | "OBJECTS"
// (the objects and listings of a business-objects module, popper only) |
// "CONTENT" (scope content, SCOPE module only) | "QUANTITIES" (read-only
// quantities lists of the scope, SCOPE module only) | "ANNOTATIONS" | "PHOTOS"
// (Viewer module with photos) | "BASE_MAPS" (base maps list, every popper
// and the docked Dessin panel) | "INFOS" (the infos listings and infos of
// the Infos module, popper only). The drawing commands live in the
// unified commands toolbar (Features/commandsToolbar). The annotation
// listings of the Dessin module are managed from the expandable panel under
// the active listing band (BandActiveListing), not from a toggle side.
const CONTENT_MODES = [
  "MESHES",
  "OBJECTS",
  "CONTENT",
  "QUANTITIES",
  "ANNOTATIONS",
  "PHOTOS",
  "BASE_MAPS",
  "INFOS",
];

const popperMapListingsSlice = createSlice({
  name: "popperMapListings",
  initialState: {
    // "Listes" header of the Dessin popper and docked panel
    // (BandActiveListing):
    // the listings panel is expanded between the active listing band and
    // the templates. In redux so it survives the popper remount between the
    // 2D and 3D editors.
    listingsPanelExpanded: initialListingsDisplayMode !== "COLLAPSED",
    // "Calques" header of the annotations popper (SectionLayers): the layers
    // list is expanded under the header. In redux for the same reason.
    layersPanelExpanded: true,
    showLayers: false,
    // null | "DRAW" | "EDIT" | "SELECT" — null = "no mode" (default): the
    // popper behaves like DRAW, and the selected annotation gets EDIT-like
    // tools via the on-map overlay (cote / segment-drag / angle padlock).
    interactionMode: null,
    collapsed: false,
    // Header toggle of the popper and of the docked PanelDrawing:
    // "ANNOTATIONS" | "PHOTOS" (Viewer module with photos) | "BASE_MAPS"
    // (base maps list). In redux (not local state) because the map editor
    // gates the photo pseudo-annotations on it (photos render only while the
    // Photos tab is active) and both surfaces must agree.
    // A page refresh reopening the Maillage module lands on its "Maillage"
    // side, like entering the module does (extraReducers below).
    // Same for a business-objects module and its "Objets" side.
    viewerContentMode:
      getInitSelectedModuleKey() === "MESHES"
        ? "MESHES"
        : isBusinessObjectsModuleKey(getInitSelectedModuleKey())
          ? "OBJECTS"
          : "ANNOTATIONS",
    // "Fonds de plan" list option (no UI any more, kept for the stored
    // state): relegate the
    // base maps without annotations — except the main one and those whose
    // image / annotations are currently shown in 3D.
    hideEmptyBaseMapsInList: false,
    // null | { [baseMapId]: count } — the annotation counts the displayed
    // base maps list shows when its host narrows them (listings displayed in
    // the popper…), null = the whole count per base map. Published by the
    // hosts (usePublishBaseMapsListCounts), read by the edit toolbar of the
    // selected base map so both show the same number.
    baseMapsListCountByBaseMapId: null,
    // "Visibilité auto" option of the base maps list: selecting a base map
    // as main hides the image / annotations of every other base map in the
    // displayed editor (useHideOtherBaseMaps).
    autoBaseMapVisibility: false,
    // "Détacher la liste" (icon of the « N fonds de plan » band on top of
    // the base maps list, BandBaseMapsSummary): the base
    // maps list lives in its own popper (PopperBaseMapsList) instead of the
    // "Fonds de plan" side of the annotations popper, which then has no such
    // side.
    baseMapsListDetached: false,
    // Compact display mode of the listings (third state of
    // ToggleListingsDisplayMode, "Listes d'annotations" header, every
    // module): no listing selector — every listing at once, each with its
    // annotation templates under it. In redux so it survives the popper
    // remount between the 2D and 3D editors. Default mode, then the user's
    // preference (localStorage).
    compact: initialListingsDisplayMode === "COMPACT",
    // « Afficher les traits de coupe » command (TOGGLE_SECTION_LINES): the
    // section marks (BASE_MAP_LINK) are rendered in the Fonds de plan and
    // Dessin modules, 2D and 3D. Arming a section line tool turns it back
    // on (startBaseMapLinkTools).
    showSectionMarks: true,
    // « Afficher les zones décalées » command (TOGGLE_OFFSET_ZONES): the
    // outlines of the offset zones are rendered in the Fonds de plan and
    // Dessin modules, 2D and 3D. Arming the offset zone tool turns it back
    // on (startOffsetZoneTools).
    showOffsetZones: true,
    // « Gabarits » toggle of the commands toolbar (ButtonToggleTemplatesPopper):
    // the popper is not rendered any more. The helpers that replace it (drawing
    // helper, paste, subtract...) still show. Not persisted: a reload brings
    // the popper back.
    hidden: false,
  },
  reducers: {
    setPopperHidden(state, action) {
      state.hidden = Boolean(action.payload);
    },
    setShowSectionMarks(state, action) {
      state.showSectionMarks = Boolean(action.payload);
    },
    setShowOffsetZones(state, action) {
      state.showOffsetZones = Boolean(action.payload);
    },
    setCompact(state, action) {
      state.compact = Boolean(action.payload);
    },
    setShowLayers(state, action) {
      state.showLayers = action.payload;
    },
    setCollapsed(state, action) {
      state.collapsed = action.payload;
    },
    setInteractionMode(state, action) {
      state.interactionMode = action.payload;
    },
    setViewerContentMode(state, action) {
      state.viewerContentMode = CONTENT_MODES.includes(action.payload)
        ? action.payload
        : "ANNOTATIONS";
    },
    // Detach: the annotations popper falls back to its annotations side.
    // Attach: it lands on its "Fonds de plan" side, where the list returns.
    setBaseMapsListDetached(state, action) {
      const detached = Boolean(action.payload);
      state.baseMapsListDetached = detached;
      if (detached && state.viewerContentMode === "BASE_MAPS") {
        state.viewerContentMode = "ANNOTATIONS";
      } else if (!detached) {
        state.viewerContentMode = "BASE_MAPS";
      }
    },
    setHideEmptyBaseMapsInList(state, action) {
      state.hideEmptyBaseMapsInList = Boolean(action.payload);
    },
    setAutoBaseMapVisibility(state, action) {
      state.autoBaseMapVisibility = Boolean(action.payload);
    },
    setBaseMapsListCountByBaseMapId(state, action) {
      state.baseMapsListCountByBaseMapId = action.payload ?? null;
    },
    setListingsPanelExpanded(state, action) {
      state.listingsPanelExpanded = Boolean(action.payload);
    },
    setLayersPanelExpanded(state, action) {
      state.layersPanelExpanded = Boolean(action.payload);
    },
  },
  extraReducers: (builder) => {
    // The "Contenu" side exists in the SCOPE module only: the popper lands
    // on the annotations when the module is entered (the content is one tab
    // away), and leaves the "Contenu" side when the module is left (the
    // other modules have no such side).
    // Same rule for the "Objets" side of the business-objects modules.
    builder.addCase("viewers/setSelectedViewerKey", (state, action) => {
      if (action.payload === "SCOPE") state.viewerContentMode = "ANNOTATIONS";
      else if (
        state.viewerContentMode === "CONTENT" ||
        // The "Quantités" side also exists in the Viewer module (THREED).
        (state.viewerContentMode === "QUANTITIES" &&
          action.payload !== "THREED")
      )
        state.viewerContentMode = "ANNOTATIONS";
      // Business-objects modules: the popper / docked panel lands on the
      // module's own objects when the module is entered.
      if (isBusinessObjectsModuleKey(action.payload))
        state.viewerContentMode = "OBJECTS";
      else if (state.viewerContentMode === "OBJECTS")
        state.viewerContentMode = "ANNOTATIONS";
      // "Maillage" side (Maillage module only): the popper lands on it when
      // the module is entered, and leaves it when the module is left.
      if (action.payload === "MESHES") state.viewerContentMode = "MESHES";
      else if (state.viewerContentMode === "MESHES")
        state.viewerContentMode = "ANNOTATIONS";
      // "Infos" side (Infos module only): left with the module.
      if (action.payload !== "COMMENTS" && state.viewerContentMode === "INFOS")
        state.viewerContentMode = "ANNOTATIONS";
    });
  },
});

export const {
  setShowLayers,
  setInteractionMode,
  setCollapsed,
  setViewerContentMode,
  setListingsPanelExpanded,
  setLayersPanelExpanded,
  setHideEmptyBaseMapsInList,
  setAutoBaseMapVisibility,
  setBaseMapsListCountByBaseMapId,
  setBaseMapsListDetached,
  setCompact,
  setShowSectionMarks,
  setShowOffsetZones,
  setPopperHidden,
} = popperMapListingsSlice.actions;

export const selectPopperHidden = (state) =>
  Boolean(state.popperMapListings.hidden);

export const selectShowSectionMarks = (state) =>
  state.popperMapListings.showSectionMarks !== false;

export const selectShowOffsetZones = (state) =>
  state.popperMapListings.showOffsetZones !== false;

export default popperMapListingsSlice.reducer;
