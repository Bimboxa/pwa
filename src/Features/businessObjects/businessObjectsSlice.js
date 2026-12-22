import { createSlice } from "@reduxjs/toolkit";

import { setSelectedViewerKey } from "Features/viewers/viewersSlice";

import {
  DEFAULT_LINK_TOOL_KEY,
  getLinkToolKey,
} from "./utils/linkToolSelectors";

const businessObjectsInitialState = {
  // db trigger ticks
  businessObjectsUpdatedAt: null,
  relsUpdatedAt: null,
  relsResourceUpdatedAt: null,
  workPackagesUpdatedAt: null,
  relsWorkPackageUpdatedAt: null,
  // PLANNING module panel tab: "WORK_STATIONS" (tasks tree) |
  // "WORK_PACKAGES" (work packages list).
  panelTabKey: "WORK_STATIONS",
  // Listing properties panel tab: "GENERAL" (name, numbering, location...)
  // | "ADVANCED" (the synced Krnet configuration: fields, state models,
  // codification, object preview). Kept across listings AND business-object
  // modules (Matériaux, Nomenclatures, Planning are distinct viewer keys)
  // so configuring several listings in a row stays on the tab.
  listingPropertiesTab: "GENERAL",
  // drawer state — own listing selection (s.listings.selectedListingId is the
  // Dessin module's active listing and must not be reused here).
  selectedListingId: null,
  // Listings panel of the module (BandActiveBusinessObjectListing: the
  // listings as rows between the header and the active listing's objects),
  // expanded by default. Own flag: popperMapListings.listingsPanelExpanded
  // is the Dessin module's. Shared by the left panel and the popper, and it
  // survives the popper remount between the 2D and 3D editors.
  listingsPanelExpanded: true,
  // ACTIVE object = the one the module works on. Set by the row click
  // alongside the {type: "BUSINESS_OBJECT"} selection, but PERSISTENT where
  // the selection is not: it survives the map selections that drawing an
  // annotation produces, so the popper stays in "Localisation" mode and the
  // LOCATE_BUSINESS_OBJECT interceptor still knows its target while the user
  // locates the object on several base maps in a row. Cleared on module
  // switch / listing switch / object deletion.
  activeBusinessObjectId: null,
  // Active work package (PLANNING module): same contract, and the Gantt's
  // target when creating slots. Mutually exclusive with the active object.
  activeWorkPackageId: null,
  // SOLO filters (display only, zonings.soloZone pattern): useAnnotationsV2
  // shows only the annotations linked to the soloed object (descendants
  // included) or work package. Toggled by the row's filter icon, never by the
  // row click itself.
  soloBusinessObjectId: null,
  // Annotation group the object solo is narrowed to (rows of « Décomposer
  // par groupe »): only the soloed object's annotations of that group show.
  // null = no narrowing; "" (NO_ANNOTATION_GROUP_KEY) = the annotations
  // without group. Always null without a soloed object.
  soloAnnotationGroupKey: null,
  // Annotation listing the object solo is narrowed to (rows of « Ventiler
  // par liste d'annotations »): only the soloed object's annotations of that
  // annotation listing show. null = no narrowing; "" = the annotations
  // without listing. Always null without a soloed object.
  soloAnnotationListingKey: null,
  soloWorkPackageId: null,
  // Tree navigation (Krnet TreeList pattern, shared by the left panel, the
  // popper and the Viewer panel):
  // - treeMode: "CHILDREN" (children of the current level only, drill-down
  //   buttons) | "DESCENDANTS" (every descendant of the level, indented —
  //   the default). A global display preference: never reset.
  // - treeScopeId: id of the current level (parent object), null = root.
  //   Reset on listing / module / panel tab switch. An id unknown to the
  //   displayed listing falls back to the root at read time.
  // - treeStateFilter: active chip of the state filter band — "ALL" |
  //   "OPEN" | "CLOSED" (types with a status, ISSUE) | a Krnet state id of
  //   the listing's primary state model. Reset with the scope.
  // - treeQtyOnly: « Qté » toggle — only the rows having a quantity, with
  //   their parents. A global display preference: never reset.
  treeMode: "DESCENDANTS",
  treeQtyOnly: false,
  treeScopeId: null,
  treeStateFilter: "ALL",
  // picking mode: business object armed for link/unlink clicks on the map
  linkingBusinessObjectId: null,
  // picking mode flavour — "LINK": a click toggles a rel ("Lien par
  // annotation"); "EXCLUDE": a click toggles an exclusion from the object's
  // "Lien par gabarit" (excludedAnnotationIds). Meaningful only while
  // linkingBusinessObjectId is set; back to "LINK" whenever it is cleared.
  linkingMode: "LINK",
  // LINK picking mode option ("Lien par gabarit" switch of the helper): a
  // click links the whole TEMPLATE of the clicked annotation
  // (linkedTemplateIds) instead of the annotation. A user preference of the
  // session: kept when the picking mode is left and armed again.
  linkingByTemplate: false,
  // "Pinceau" tool of the picking mode — null | "FACE" | "EDGE": a click
  // links ONE face / edge of an annotation (utils/businessObjectPartLinks)
  // instead of the annotation; wins over linkingByTemplate. Meaningful only
  // while linkingBusinessObjectId is set (read it through
  // utils/linkToolSelectors).
  linkingPartType: null,
  // link tool of the objects' rows (ButtonBusinessObjectLinkTool): the tool
  // picked last — a constants/linkTools key —, shown on every row and armed
  // by its button. Follows the tool armed from anywhere, for the session.
  linkToolKey: DEFAULT_LINK_TOOL_KEY,
  // main action of the "Relier" button of the "Quantités" tab — "TEMPLATE"
  // (default) | "ANNOTATION" | "PART" (brush): the last tool picked in its
  // menu, for the session.
  linkButtonMode: "TEMPLATE",
  // picking mode: work package armed for link/unlink clicks on the map
  // (one live link per annotation and listing — replace rule)
  linkingWorkPackageId: null,
};

// The rows' link tool follows the tool of the armed picking mode.
function syncLinkToolKey(state) {
  if (!state.linkingBusinessObjectId) return;
  state.linkToolKey = getLinkToolKey({
    mode: state.linkingMode,
    byTemplate: state.linkingByTemplate,
    partType: state.linkingPartType,
  });
}

// Every state that targets ONE object / work package: cleared together on a
// module switch, a listing switch and a panel tab switch.
function resetObjectFocus(state) {
  state.activeBusinessObjectId = null;
  state.activeWorkPackageId = null;
  state.soloBusinessObjectId = null;
  state.soloAnnotationGroupKey = null;
  state.soloAnnotationListingKey = null;
  state.soloWorkPackageId = null;
  state.linkingBusinessObjectId = null;
  state.linkingMode = "LINK";
  state.linkingWorkPackageId = null;
}

// Tree navigation targets ONE listing: back to the root, no state filter.
function resetTreeNavigation(state) {
  state.treeScopeId = null;
  state.treeStateFilter = "ALL";
}

export const businessObjectsSlice = createSlice({
  name: "businessObjects",
  initialState: businessObjectsInitialState,
  reducers: {
    triggerBusinessObjectsUpdate: (state) => {
      state.businessObjectsUpdatedAt = Date.now();
    },
    triggerRelsBusinessObjectAnnotationUpdate: (state) => {
      state.relsUpdatedAt = Date.now();
    },
    triggerRelsBusinessObjectResourceUpdate: (state) => {
      state.relsResourceUpdatedAt = Date.now();
    },
    triggerWorkPackagesUpdate: (state) => {
      state.workPackagesUpdatedAt = Date.now();
    },
    triggerRelsWorkPackageAnnotationUpdate: (state) => {
      state.relsWorkPackageUpdatedAt = Date.now();
    },
    //
    setSelectedListingId: (state, action) => {
      state.selectedListingId = action.payload;
      resetObjectFocus(state);
      resetTreeNavigation(state);
    },
    setActiveBusinessObjectId: (state, action) => {
      state.activeBusinessObjectId = action.payload;
      if (action.payload) state.activeWorkPackageId = null;
    },
    setActiveWorkPackageId: (state, action) => {
      state.activeWorkPackageId = action.payload;
      if (action.payload) {
        state.activeBusinessObjectId = null;
        state.linkingBusinessObjectId = null;
        state.linkingMode = "LINK";
      }
    },
    // the whole object (any narrowing to an annotation group is dropped)
    setSoloBusinessObjectId: (state, action) => {
      state.soloBusinessObjectId = action.payload;
      state.soloAnnotationGroupKey = null;
      state.soloAnnotationListingKey = null;
      if (action.payload) state.soloWorkPackageId = null;
    },
    // payload: {id, groupKey, annotationListingKey} — the object's
    // annotations of ONE annotation group (groupKey "" = the annotations
    // without group) and / or of ONE annotation listing
    // (annotationListingKey "" = the annotations without listing)
    setSoloBusinessObjectGroup: (state, action) => {
      const { id, groupKey, annotationListingKey } = action.payload ?? {};
      state.soloBusinessObjectId = id ?? null;
      state.soloAnnotationGroupKey = id ? (groupKey ?? null) : null;
      state.soloAnnotationListingKey = id
        ? (annotationListingKey ?? null)
        : null;
      if (id) state.soloWorkPackageId = null;
    },
    setSoloWorkPackageId: (state, action) => {
      state.soloWorkPackageId = action.payload;
      if (action.payload) {
        state.soloBusinessObjectId = null;
        state.soloAnnotationGroupKey = null;
        state.soloAnnotationListingKey = null;
      }
    },
    setLinkingWorkPackageId: (state, action) => {
      state.linkingWorkPackageId = action.payload;
      if (action.payload) {
        state.linkingBusinessObjectId = null;
        state.linkingMode = "LINK";
      }
    },
    setPanelTabKey: (state, action) => {
      state.panelTabKey = action.payload;
      resetObjectFocus(state);
      resetTreeNavigation(state);
    },
    setListingPropertiesTab: (state, action) => {
      state.listingPropertiesTab = action.payload;
    },
    setTreeMode: (state, action) => {
      state.treeMode =
        action.payload === "DESCENDANTS" ? "DESCENDANTS" : "CHILDREN";
    },
    setTreeQtyOnly: (state, action) => {
      state.treeQtyOnly = Boolean(action.payload);
    },
    setTreeScopeId: (state, action) => {
      state.treeScopeId = action.payload ?? null;
    },
    // payload: an object id (LINK mode) | {id, mode: "LINK" | "EXCLUDE",
    // tool?: "TEMPLATE" | "ANNOTATION" | "PART", partType?: "FACE" | "EDGE"}
    // | null (exit the picking mode). Without `tool` the "Lien par gabarit"
    // preference is kept and the brush is off; partType: the brush's part
    // (faces by default).
    setLinkingBusinessObjectId: (state, action) => {
      const payload = action.payload;
      const isObject = payload !== null && typeof payload === "object";
      const id = (isObject ? payload.id : payload) ?? null;
      const mode = isObject && payload.mode === "EXCLUDE" ? "EXCLUDE" : "LINK";
      const tool = isObject ? payload.tool : null;
      state.linkingBusinessObjectId = id;
      state.linkingMode = id ? mode : "LINK";
      state.linkingPartType =
        id && tool === "PART"
          ? payload.partType === "EDGE"
            ? "EDGE"
            : "FACE"
          : null;
      if (id && tool) state.linkingByTemplate = tool === "TEMPLATE";
      if (id) state.linkingWorkPackageId = null;
      // an explicit tool becomes the rows' tool; a bare arming (no tool) does
      // not change it
      if (id && tool) syncLinkToolKey(state);
    },
    setLinkingByTemplate: (state, action) => {
      state.linkingByTemplate = Boolean(action.payload);
      state.linkingPartType = null;
      syncLinkToolKey(state);
    },
    // tool of the objects' rows: a constants/linkTools key
    setLinkToolKey: (state, action) => {
      state.linkToolKey = action.payload || DEFAULT_LINK_TOOL_KEY;
    },
    // tool of the armed picking mode: "TEMPLATE" | "ANNOTATION" | "PART"
    setLinkingTool: (state, action) => {
      const tool = action.payload;
      state.linkingByTemplate = tool === "TEMPLATE";
      state.linkingPartType =
        tool === "PART" ? (state.linkingPartType ?? "FACE") : null;
      syncLinkToolKey(state);
    },
    // flavour of the armed picking mode: "LINK" (include) | "EXCLUDE"
    setLinkingMode: (state, action) => {
      if (!state.linkingBusinessObjectId) return;
      state.linkingMode = action.payload === "EXCLUDE" ? "EXCLUDE" : "LINK";
      syncLinkToolKey(state);
    },
    // part type of the brush tool: "FACE" | "EDGE" | null (brush off)
    setLinkingPartType: (state, action) => {
      const partType = action.payload;
      state.linkingPartType =
        partType === "FACE" || partType === "EDGE" ? partType : null;
      syncLinkToolKey(state);
    },
    setLinkButtonMode: (state, action) => {
      state.linkButtonMode = ["ANNOTATION", "PART"].includes(action.payload)
        ? action.payload
        : "TEMPLATE";
    },
    setTreeStateFilter: (state, action) => {
      state.treeStateFilter = action.payload ?? "ALL";
    },
    setListingsPanelExpanded: (state, action) => {
      state.listingsPanelExpanded = Boolean(action.payload);
    },
  },
  extraReducers: (builder) => {
    // A module switch clears the active object, the solo and the picking mode
    // — leaving the business-objects modules, or moving between two of them
    // (one per business object type: a soloed object of type A must not
    // leak into the module of type B). Keyed on the MODULE switch (not on a
    // viewer unmount): the 2D↔3D editor toggle (T) unmounts the 2D viewer
    // while the module stays selected (setModuleEditorKey), and the state
    // must survive it. useSwitchViewer never re-dispatches the same key.
    builder.addCase(setSelectedViewerKey, (state) => {
      resetObjectFocus(state);
      resetTreeNavigation(state);
    });
  },
});

export const {
  triggerBusinessObjectsUpdate,
  triggerRelsBusinessObjectAnnotationUpdate,
  triggerRelsBusinessObjectResourceUpdate,
  triggerWorkPackagesUpdate,
  triggerRelsWorkPackageAnnotationUpdate,
  setSelectedListingId,
  setActiveBusinessObjectId,
  setActiveWorkPackageId,
  setSoloBusinessObjectId,
  setSoloBusinessObjectGroup,
  setSoloWorkPackageId,
  setLinkingWorkPackageId,
  setPanelTabKey,
  setListingPropertiesTab,
  setTreeMode,
  setTreeQtyOnly,
  setTreeScopeId,
  setLinkingBusinessObjectId,
  setLinkingByTemplate,
  setLinkingTool,
  setLinkToolKey,
  setLinkingMode,
  setLinkingPartType,
  setLinkButtonMode,
  setTreeStateFilter,
  setListingsPanelExpanded,
} = businessObjectsSlice.actions;

export default businessObjectsSlice.reducer;
