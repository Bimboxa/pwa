import { createSlice } from "@reduxjs/toolkit";
import theme from "Styles/theme";

import { DEFAULT_PDF_VECTOR_FILTERS } from "Features/pdfVectors/utils/filterPdfVectorPaths";

//import demoMarker from "./data/demoMarker";

const baseMapCreatorInitialState = {
  open: false,
  //
  pdfFile: null,
  // Project resource the pdfFile was loaded from (create "from resources"),
  // null when the file comes from disk / clipboard. { id, kind, name }.
  pdfSourceResource: null,
  pdfImageUrl: null,
  //
  pageNumber: 1,
  rotate: 0, // rotation angle in deg 0 - 90 - 180 - 270
  bboxInRatio: {
    x1: 0,
    y1: 0,
    x2: 1,
    y2: 1,
  },
  //
  blueprintScale: "",
  baseMapName: "",
  // 3D orientation applied to the next added base map: "HORIZONTAL" (plan)
  // or "VERTICAL" (facade / section). Each temp base map keeps its own.
  orientation: "HORIZONTAL",
  oneBaseMapPerPage: false,
  creating: false,
  //
  tempBaseMaps: [],
  //
  sourceContainerId: null,
  sourceContentArea: null,
  sourcePageId: null,
  sourcePortfolioId: null,
  // "Régénérer depuis le PDF": the creator dialog re-opens on the stored
  // single-page PDF of an existing base map (crop pre-filled, rotation and
  // scale locked, dpi editable). null = normal creation flow.
  regenerate: null, // { baseMapId, baseMapName, dpi, createdFrom }
  // Vectors of the PDF page (Features/pdfVectors). Left column mode:
  // "PAGES" (page thumbnails) | "VECTORS" (filters, wider column).
  leftTab: "PAGES",
  // the next added base map takes the filtered vectors of its crop
  vectorsEnabled: false,
  vectorFilters: DEFAULT_PDF_VECTOR_FILTERS,
  // opacity (%) of the page image under the vectors preview
  vectorPreviewImageOpacity: 35,
};

export const baseMapCreatorSlice = createSlice({
  name: "baseMapCreator",
  initialState: baseMapCreatorInitialState,
  reducers: {
    setOpenBaseMapCreator: (state, action) => {
      state.open = action.payload;
      if (!action.payload) {
        state.regenerate = null;
        state.pdfSourceResource = null;
      }
    },
    openRegenerateBaseMap: (state, action) => {
      const { baseMapId, baseMapName, createdFrom } = action.payload;
      const bbox = createdFrom?.bboxInRatio ?? { x1: 0, y1: 0, x2: 1, y2: 1 };
      state.regenerate = {
        baseMapId,
        baseMapName: baseMapName ?? "",
        dpi: createdFrom?.dpi ?? null,
        createdFrom,
      };
      state.open = true;
      // page IN the resource (1 for an extracted page, the original page
      // when the whole PDF was kept as source)
      state.pageNumber = createdFrom?.pageNumber ?? 1;
      state.rotate = createdFrom?.rotation ?? 0;
      state.bboxInRatio = { ...bbox };
      state.blueprintScale = createdFrom?.blueprintScale ?? "";
      state.baseMapName = baseMapName ?? "";
      state.oneBaseMapPerPage = false;
      state.tempBaseMaps = [];
    },
    setRegenerateDpi: (state, action) => {
      if (state.regenerate) state.regenerate.dpi = action.payload;
    },
    setPdfFile: (state, action) => {
      state.pdfFile = action.payload;
      state.pdfSourceResource = null;
    },
    setPdfSourceResource: (state, action) => {
      state.pdfSourceResource = action.payload ?? null;
    },
    setPdfImageUrl: (state, action) => {
      state.pdfImageUrl = action.payload;
    },
    setPageNumber: (state, action) => {
      state.pageNumber = action.payload;
    },
    setRotate: (state, action) => {
      state.rotate = action.payload;
    },
    setBboxInRatio: (state, action) => {
      state.bboxInRatio = action.payload;
    },
    setBlueprintScale: (state, action) => {
      state.blueprintScale = action.payload;
    },
    setBaseMapName: (state, action) => {
      state.baseMapName = action.payload;
    },
    setOrientation: (state, action) => {
      state.orientation = action.payload;
    },
    setOneBaseMapPerPage: (state, action) => {
      state.oneBaseMapPerPage = action.payload;
    },
    setCreating: (state, action) => {
      state.creating = action.payload;
    },
    addTempBaseMap: (state, action) => {
      state.tempBaseMaps.push(action.payload);
    },
    removeTempBaseMap: (state, action) => {
      state.tempBaseMaps = state.tempBaseMaps.filter((baseMap) => baseMap.id !== action.payload.id);
    },
    updateTempBaseMap: (state, action) => {
      const { id, updates } = action.payload;
      const index = state.tempBaseMaps.findIndex((baseMap) => baseMap.id === id);
      if (index !== -1) {
        state.tempBaseMaps[index] = { ...state.tempBaseMaps[index], ...updates };
      }
    },
    setTempBaseMaps: (state, action) => {
      state.tempBaseMaps = action.payload;
    },
    setCreatorLeftTab: (state, action) => {
      state.leftTab = action.payload;
    },
    setVectorsEnabled: (state, action) => {
      state.vectorsEnabled = Boolean(action.payload);
    },
    // partial update
    setVectorFilters: (state, action) => {
      state.vectorFilters = { ...state.vectorFilters, ...action.payload };
    },
    setVectorPreviewImageOpacity: (state, action) => {
      state.vectorPreviewImageOpacity = action.payload;
    },
    resetPdfVectors: (state) => {
      state.leftTab = "PAGES";
      state.vectorsEnabled = false;
      state.vectorFilters = DEFAULT_PDF_VECTOR_FILTERS;
      state.vectorPreviewImageOpacity = 35;
    },
    setSourceContainer: (state, action) => {
      const { containerId, contentArea, pageId, portfolioId } = action.payload || {};
      state.sourceContainerId = containerId ?? null;
      state.sourceContentArea = contentArea ?? null;
      state.sourcePageId = pageId ?? null;
      state.sourcePortfolioId = portfolioId ?? null;
    },
    clearSourceContainer: (state) => {
      state.sourceContainerId = null;
      state.sourceContentArea = null;
      state.sourcePageId = null;
      state.sourcePortfolioId = null;
    },
  },
});

export const {
  setPdfImageUrl,
  setOpenBaseMapCreator,
  setPdfFile,
  setPdfSourceResource,
  setPageNumber,
  setRotate,
  setBboxInRatio,
  setBlueprintScale,
  setBaseMapName,
  setOrientation,
  setOneBaseMapPerPage,
  setCreating,
  addTempBaseMap,
  removeTempBaseMap,
  updateTempBaseMap,
  setTempBaseMaps,
  setSourceContainer,
  clearSourceContainer,
  openRegenerateBaseMap,
  setRegenerateDpi,
  setCreatorLeftTab,
  setVectorsEnabled,
  setVectorFilters,
  setVectorPreviewImageOpacity,
  resetPdfVectors,
} = baseMapCreatorSlice.actions;

export default baseMapCreatorSlice.reducer;
