import { createSlice } from "@reduxjs/toolkit";

import getInitSelectedModuleKey from "Features/init/services/getInitSelectedModuleKey";
import setInitSelectedModuleKey from "Features/init/services/setInitSelectedModuleKey";
import getInitEditorKeyByModule from "Features/init/services/getInitEditorKeyByModule";
import setInitEditorKeyByModule from "Features/init/services/setInitEditorKeyByModule";
import getInitScopeVisibility from "Features/init/services/getInitScopeVisibility";

import {
  BASE_MAPS_IMAGE_MODE,
  isBaseMapsImageMode,
} from "Features/baseMaps/constants/baseMapsImageMode";
import { isBaseMapsScanMode } from "Features/baseMaps/constants/baseMapsScanMode";
import { isCompareAxis } from "Features/baseMapsCompare/constants/baseMapsCompareConstants";
import {
  BASE_MAPS_VECTOR_MODE,
  isBaseMapsVectorMode,
} from "Features/baseMaps/constants/baseMapsVectorMode";
import {
  DEFAULT_SOLO_DIM_STYLE,
  isSoloDimStyle,
} from "Features/annotations/constants/soloDimStyle";

const viewersInitialState = {
  // The left-band selection is a MODULE key ("MAP" = Dessin, "THREED",
  // "BASE_MAPS", "PORTFOLIO", ...). Kept named selectedViewerKey to avoid a
  // big-bang rename of its many consumers. Restored from localStorage so a
  // page refresh reopens the last visited module (the scope-change landing
  // lives in useLandingViewerModuleOnScopeOpen).
  selectedViewerKey: getInitSelectedModuleKey() ?? "MAP",
  // Active editor inside multi-editor modules (generalizes pov.viewerMode):
  // the Dessin, Viewer and Zones modules can display the 2D map editor or the
  // 3D editor. THREED and ZONES are seeded so selectEffectiveViewerKey never
  // falls back to the module key (the Viewer and Zones modules' 2D editor is
  // the shared "MAP" instance, not their own key). Restored from localStorage
  // (the getter always merges over the seeded defaults).
  editorKeyByModule: getInitEditorKeyByModule(),
  viewerReturnContext: null, // { fromViewer, portfolioId, listingId, ... }
  // 2D map editors: hide the main baseMap image entirely (toggled from the
  // top-bar baseMap selector's eye, and from the main row's eye in the base
  // maps list). Per-scope local state: saved to localStorage by
  // scopeVisibilityPersistMiddleware, restored on scope selection.
  hideBaseMapImageInViewer: false,
  // 2D map editors: hide the annotations entirely (toggled from the count
  // badge of the top-bar baseMap selector / Viewer 2D selected chip).
  // Per-scope local state, same lifecycle as hideBaseMapImageInViewer.
  hideAnnotationsInViewer: false,
  // 2D map editors: OTHER base maps overlaid (greyed) on the main one — the
  // ids whose image / annotations are shown (eye / badge of the base maps
  // list). Only the base maps parallel to the main one are actually drawn
  // (see useBaseMapOverlays). Per-scope local state, same lifecycle as
  // hideBaseMapImageInViewer; kept apart from the 3D eyes
  // (threedEditor.visibleBaseMapIdsIn3d).
  visibleBaseMapIdsIn2d: [],
  annotationsBaseMapIdsIn2d: [],
  // « Comparer les fonds de plan » (2D editor of the Dessin module,
  // Features/baseMapsCompare): direction of the slider line splitting the
  // main base map and the overlaid ones ("VERTICAL" / "HORIZONTAL"), null
  // while off. Session state, never persisted.
  baseMapsCompareAxis: null,
  // Global display of the base map images (hidden / light grey / as is),
  // layered over the eyes and opacities above: read by the 2D map editors,
  // the base maps grid and the 3D scene. Per-scope local state, same
  // lifecycle as hideBaseMapImageInViewer.
  baseMapsImageMode: BASE_MAPS_IMAGE_MODE.FULL,
  // The SCOPE module (pinned base maps grid) lands on the light grey image
  // mode: the mode in force before entering it, restored when leaving it
  // (null while outside the module).
  baseMapsImageModeBeforeScope: null,
  // Scans carried by base maps in 3D (hidden / points / realistic), same
  // per-scope lifecycle as baseMapsImageMode (bottom bar « Scan 3D »).
  // null = never chosen in this scope: no point cloud is decoded and the
  // « Scène 3D » meshes keep showing.
  baseMapsScanMode: null,
  // Vectors carried by base maps (hidden / translucent / as imported), 2D
  // and 3D. Same per-scope lifecycle as baseMapsImageMode (bottom bar
  // « Vecteurs », SelectorBaseMapsVectorMode).
  baseMapsVectorMode: BASE_MAPS_VECTOR_MODE.NORMAL,
  // Look of the annotations left out of a solo (hidden / light grey
  // wireframe / translucent), same in the 2D editors and the 3D scene. Same
  // per-scope lifecycle as baseMapsImageMode (bottom bar ButtonSoloDimStyle).
  soloDimStyle: DEFAULT_SOLO_DIM_STYLE,
  // Legend of the editors (2D and 3D): null = the annotations are drawn with
  // their own colors / materials; a business objects listing id = they are
  // drawn with the legend style (color + texture) of the objects of that
  // listing they feed, the others get the solo dim look (soloDimStyle). Same
  // per-scope lifecycle as baseMapsImageMode (bottom bar SelectorLegendMode).
  legendListingId: null,
  // Dessin module (2D and 3D editors): the content of the OTHER displayed
  // base maps (image + annotations) is greyed, so the active base map
  // stands out — or left as is. Same per-scope lifecycle as
  // baseMapsImageMode (bottom bar ButtonToggleOtherBaseMapsGreyed).
  otherBaseMapsGreyed: true,
  // bottom bar « Zmap »: height map meshes of the scan base maps (3D)
  baseMapsZMapVisible: false,
  // bottom bar « Filaire »: GLB scenes of the scan base maps drawn as
  // wireframes (3D)
  baseMapsSceneWireframe: false,
  // Scope whose initial top-down fit already ran (ThreedInitialFitOnLanding).
  // In redux (not a component ref) so the 2D/3D editor toggles — which
  // unmount the component — don't re-arm the fit; reset when the scope
  // closes so reopening fits again.
  initialFitDoneForScopeId: null,
  // Freshly created scope: land on the Dessin module (2D editor) instead of
  // the Viewer — set by the scope creation flows, cleared when the scope
  // selection moves away.
  landOnDrawScopeId: null,
  // Initial 3D camera pose declared by the scope's Krto configuration
  // (`landing.camera3d`): set by the landing, consumed once by the 3D editor
  // (ThreedLandingCamera) as soon as its renderer is ready.
  pendingLandingCamera3d: null,
};

export const viewersSlice = createSlice({
  name: "viewers",
  initialState: viewersInitialState,
  reducers: {
    setSelectedViewerKey: (state, action) => {
      const previousKey = state.selectedViewerKey;
      state.selectedViewerKey = action.payload;
      setInitSelectedModuleKey(action.payload);
      // SCOPE module: light grey base map images by default (the drawings
      // are the subject of the grid); the previous mode comes back on exit.
      if (action.payload === "SCOPE" && previousKey !== "SCOPE") {
        state.baseMapsImageModeBeforeScope = state.baseMapsImageMode;
        state.baseMapsImageMode = BASE_MAPS_IMAGE_MODE.FADED;
      } else if (action.payload !== "SCOPE" && previousKey === "SCOPE") {
        if (state.baseMapsImageModeBeforeScope) {
          state.baseMapsImageMode = state.baseMapsImageModeBeforeScope;
        }
        state.baseMapsImageModeBeforeScope = null;
      }
    },
    setModuleEditorKey: (state, action) => {
      const { moduleKey, editorKey } = action.payload;
      state.editorKeyByModule[moduleKey] = editorKey;
      setInitEditorKeyByModule({ ...state.editorKeyByModule });
    },
    setViewerReturnContext: (state, action) => {
      state.viewerReturnContext = action.payload;
    },
    setHideBaseMapImageInViewer: (state, action) => {
      state.hideBaseMapImageInViewer = Boolean(action.payload);
    },
    setHideAnnotationsInViewer: (state, action) => {
      state.hideAnnotationsInViewer = Boolean(action.payload);
    },
    toggleBaseMapVisibleIn2d: (state, action) => {
      const id = action.payload;
      state.visibleBaseMapIdsIn2d = state.visibleBaseMapIdsIn2d.includes(id)
        ? state.visibleBaseMapIdsIn2d.filter((i) => i !== id)
        : [...state.visibleBaseMapIdsIn2d, id];
    },
    toggleBaseMapAnnotationsIn2d: (state, action) => {
      const id = action.payload;
      state.annotationsBaseMapIdsIn2d =
        state.annotationsBaseMapIdsIn2d.includes(id)
          ? state.annotationsBaseMapIdsIn2d.filter((i) => i !== id)
          : [...state.annotationsBaseMapIdsIn2d, id];
    },
    // Bulk replacement of the 2D overlays ("Visibilité auto" of the base
    // maps list: every other base map hidden at once).
    setVisibleBaseMapIdsIn2d: (state, action) => {
      state.visibleBaseMapIdsIn2d = action.payload ?? [];
    },
    setAnnotationsBaseMapIdsIn2d: (state, action) => {
      state.annotationsBaseMapIdsIn2d = action.payload ?? [];
    },
    setBaseMapsCompareAxis: (state, action) => {
      state.baseMapsCompareAxis = isCompareAxis(action.payload)
        ? action.payload
        : null;
    },
    setBaseMapsImageMode: (state, action) => {
      state.baseMapsImageMode = isBaseMapsImageMode(action.payload)
        ? action.payload
        : BASE_MAPS_IMAGE_MODE.FULL;
    },
    setBaseMapsScanMode: (state, action) => {
      state.baseMapsScanMode = isBaseMapsScanMode(action.payload)
        ? action.payload
        : null;
    },
    setBaseMapsVectorMode: (state, action) => {
      state.baseMapsVectorMode = isBaseMapsVectorMode(action.payload)
        ? action.payload
        : BASE_MAPS_VECTOR_MODE.NORMAL;
    },
    setSoloDimStyle: (state, action) => {
      state.soloDimStyle = isSoloDimStyle(action.payload)
        ? action.payload
        : DEFAULT_SOLO_DIM_STYLE;
    },
    setLegendListingId: (state, action) => {
      state.legendListingId = action.payload || null;
    },
    setOtherBaseMapsGreyed: (state, action) => {
      state.otherBaseMapsGreyed = Boolean(action.payload);
    },
    setBaseMapsZMapVisible: (state, action) => {
      state.baseMapsZMapVisible = Boolean(action.payload);
    },
    setBaseMapsSceneWireframe: (state, action) => {
      state.baseMapsSceneWireframe = Boolean(action.payload);
    },
    setInitialFitDoneForScopeId: (state, action) => {
      state.initialFitDoneForScopeId = action.payload ?? null;
    },
    setLandOnDrawScopeId: (state, action) => {
      state.landOnDrawScopeId = action.payload ?? null;
    },
    setPendingLandingCamera3d: (state, action) => {
      state.pendingLandingCamera3d = action.payload ?? null;
    },
  },
  extraReducers: (builder) => {
    // A baseMap hidden in one scope must not open the next one blank:
    // restore the scope's own saved toggles, else the defaults.
    builder.addCase("scopes/setSelectedScopeId", (state, action) => {
      const visibility = getInitScopeVisibility(action.payload);
      const saved = visibility?.viewer2d;
      state.hideBaseMapImageInViewer = Boolean(saved?.hideBaseMapImageInViewer);
      state.hideAnnotationsInViewer = Boolean(saved?.hideAnnotationsInViewer);
      state.visibleBaseMapIdsIn2d = saved?.visibleBaseMapIdsIn2d ?? [];
      state.annotationsBaseMapIdsIn2d = saved?.annotationsBaseMapIdsIn2d ?? [];
      state.baseMapsImageMode =
        visibility?.baseMapsImageMode ?? BASE_MAPS_IMAGE_MODE.FULL;
      state.baseMapsScanMode = visibility?.baseMapsScanMode ?? null;
      state.baseMapsVectorMode =
        visibility?.baseMapsVectorMode ?? BASE_MAPS_VECTOR_MODE.NORMAL;
      state.soloDimStyle = visibility?.soloDimStyle ?? DEFAULT_SOLO_DIM_STYLE;
      state.legendListingId = visibility?.legendListingId ?? null;
      state.otherBaseMapsGreyed = visibility?.otherBaseMapsGreyed ?? true;
      state.baseMapsZMapVisible = Boolean(visibility?.baseMapsZMapVisible);
      state.baseMapsSceneWireframe = Boolean(
        visibility?.baseMapsSceneWireframe
      );
      // The restored module may be SCOPE (page reload): same light grey
      // default, the restored mode is what comes back on exit.
      if (state.selectedViewerKey === "SCOPE") {
        state.baseMapsImageModeBeforeScope = state.baseMapsImageMode;
        state.baseMapsImageMode = BASE_MAPS_IMAGE_MODE.FADED;
      } else {
        state.baseMapsImageModeBeforeScope = null;
      }
    });
  },
});

export const {
  setSelectedViewerKey,
  setModuleEditorKey,
  setViewerReturnContext,
  setHideBaseMapImageInViewer,
  setHideAnnotationsInViewer,
  toggleBaseMapVisibleIn2d,
  toggleBaseMapAnnotationsIn2d,
  setVisibleBaseMapIdsIn2d,
  setAnnotationsBaseMapIdsIn2d,
  setBaseMapsCompareAxis,
  setBaseMapsImageMode,
  setBaseMapsScanMode,
  setBaseMapsVectorMode,
  setSoloDimStyle,
  setLegendListingId,
  setOtherBaseMapsGreyed,
  setBaseMapsZMapVisible,
  setBaseMapsSceneWireframe,
  setInitialFitDoneForScopeId,
  setLandOnDrawScopeId,
  setPendingLandingCamera3d,
  //
} = viewersSlice.actions;

export default viewersSlice.reducer;
