import { BASE_MAPS_GRID_PHASE } from "../constants/baseMapsGridConstants";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

// The Fonds de plan module ("BASE_MAPS") gives the base maps grid, in 2D
// (LayerBaseMapsGrid) and in 3D (BaseMapsGridManager) alike, a "select"
// click: a click on a sheet SELECTS the base map without leaving the grid
// (outline on the table = baseMapsGrid.selectedBaseMapId, BASE_MAP item of
// the properties panel, highlighted row of the "Fonds de plan" list) — never
// a change of main base map while the table is displayed (the editor under
// the 2D table, the anchor of the 3D one). A double-click opens the sheet;
// G / Escape / the grid button close the table on the selected sheet, which
// becomes the main base map.
// Single source of truth for both grids.
export default function selectBaseMapsGridBaseMapsModule(state) {
  return state.viewers.selectedViewerKey === "BASE_MAPS";
}

// Fonds de plan module AND its grid displayed (2D phase not closed, or 3D
// grid mode active, for the displayed editor).
export function selectBaseMapsGridBaseMapsModuleOpen(state) {
  if (!selectBaseMapsGridBaseMapsModule(state)) return false;
  return isThreedFamilyViewerKey(selectEffectiveViewerKey(state))
    ? Boolean(state.threedEditor.baseMapsGridMode.active)
    : state.baseMapsGrid.phase !== BASE_MAPS_GRID_PHASE.CLOSED;
}
