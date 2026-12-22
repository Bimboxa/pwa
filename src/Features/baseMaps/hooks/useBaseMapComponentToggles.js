import { useDispatch, useSelector } from "react-redux";

import {
  toggleBaseMapClippingIn3d,
  setBaseMapClipBoxShownIn3d,
  toggleScene3dHiddenIn3d,
} from "Features/threedEditor/threedEditorSlice";
import {
  setBaseMapHiddenVectorLayerNames,
  toggleBaseMapVectorsHidden,
} from "Features/baseMaps/baseMapsSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { getScene3dDisplay3d } from "Features/scene3d/constants/scene3dConstants";
import getVectorImportDisplay from "Features/vectorImport/utils/getVectorImportDisplay";
import { getBaseMapVectorImport } from "Features/vectorImport/utils/vectorImportSource";
import getHiddenVectorLayerNames from "Features/vectorImport/utils/getHiddenVectorLayerNames";
import { isVectorsModeNone } from "Features/vectorImport/utils/isBaseMapVectorsHidden";
import copyBaseMapVectorsToClipboardService from "Features/vectorImport/services/copyBaseMapVectorsToClipboardService";
import activateBaseMapVersion from "../utils/activateBaseMapVersion";

// Toggles of the COMPONENTS a base map may carry besides its image: its 3D
// model (« 3D » chip), its imported vectors and its clipping plane (scissors
// + clip box). Each getter returns null when the base map has no such
// component (or when it does not apply to the displayed editor), else the
// `{ on, onToggle, ... }` descriptor rendered by the controls.
// Shared by the base maps list (SectionBaseMapsList → RowBaseMapInList) and
// the top bar selector (BaseMapSelectorInMapEditorV2) so both drive the same
// state.
export default function useBaseMapComponentToggles() {
  const dispatch = useDispatch();

  // strings

  const scansHiddenGloballyS =
    "3D masquée par le sélecteur Scan 3D de la barre du bas";
  const vectorsHiddenGloballyS =
    "Vecteurs masqués par le sélecteur Vecteurs de la barre du bas";

  // data

  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const isThreedDisplayed = isThreedFamilyViewerKey(effectiveViewerKey);

  const clippingIds = useSelector((s) => s.threedEditor.clippingBaseMapIdsIn3d);
  const clipBoxIds = useSelector((s) => s.threedEditor.clipBoxBaseMapIdsIn3d);
  const hiddenScanIds = useSelector(
    (s) => s.threedEditor.hiddenScene3dBaseMapIdsIn3d
  );
  const hiddenVectorsBaseMapIds = useSelector(
    (s) => s.baseMaps.hiddenVectorsBaseMapIds
  );
  const hiddenVectorLayerNamesById = useSelector(
    (s) => s.baseMaps.hiddenVectorLayerNamesById
  );
  // Bottom bar « Scan 3D » selector: an explicit « Masqué » (with the
  // « Zmap » off) hides every scan whatever the chips, which are then
  // frozen (off, not editable).
  const scansHiddenGlobally = useSelector(
    (s) =>
      s.viewers.baseMapsScanMode === "NONE" && !s.viewers.baseMapsZMapVisible
  );

  // Bottom bar « Vecteurs » selector on « Aucun »: every vector is hidden
  // whatever the buttons, which are then frozen (off, not editable).
  const vectorsHiddenGlobally = useSelector(isVectorsModeNone);

  // helpers

  // « 3D » chip of the base maps carrying a 3D model: « Scène 3D » mesh
  // (disabled unless displayed as a mesh) or local point cloud (shown with
  // the bottom bar « Scan 3D » mode).
  function getScanButton(map) {
    if (!map?.scene3d && !map?.localScan) return null;
    if (scansHiddenGlobally) {
      return {
        on: false,
        disabled: true,
        disabledTooltip: scansHiddenGloballyS,
        onToggle: null,
      };
    }
    return {
      on: !hiddenScanIds.includes(map.id),
      disabled: Boolean(map.scene3d) && getScene3dDisplay3d(map) !== "MESH",
      onToggle: () => dispatch(toggleScene3dHiddenIn3d(map.id)),
    };
  }

  // Vectors button of the base maps imported from a vector file (DXF, SVG):
  // shows / hides the imported vectors, drawn over the image of the base
  // map. Imports made before the vectors belonged to the base map keep them
  // in a listing: the button flips their active version instead (blank
  // sheet + annotations / rasterized image).
  function getVectorButton(map) {
    const vectorImport = map ? getBaseMapVectorImport(map) : null;
    if (!vectorImport) return null;
    const legacyDisplay = getVectorImportDisplay(map);
    if (legacyDisplay) {
      return {
        on: legacyDisplay.vectorsShown,
        onToggle: () =>
          activateBaseMapVersion(
            map.id,
            legacyDisplay.toggleVersionId,
            dispatch
          ),
      };
    }
    // legacy import that lost one of its two versions: nothing to flip
    if (vectorImport.listingId) return null;
    // Layers of the source file (no application layer): shown / hidden
    // from the menu next to the button (MenuBaseMapVectorLayers).
    const hiddenNames = getHiddenVectorLayerNames(
      map,
      hiddenVectorLayerNamesById
    );
    const setHiddenNames = (names) =>
      dispatch(setBaseMapHiddenVectorLayerNames({ baseMapId: map.id, names }));
    const layers = (vectorImport.layers ?? []).map((layer) => ({
      name: layer.name,
      count: layer.count,
      on: !hiddenNames.includes(layer.name),
    }));
    return {
      ...(vectorsHiddenGlobally
        ? {
            on: false,
            disabled: true,
            disabledTooltip: vectorsHiddenGloballyS,
            onToggle: null,
          }
        : {
            on: !hiddenVectorsBaseMapIds.includes(map.id),
            onToggle: () => dispatch(toggleBaseMapVectorsHidden(map.id)),
          }),
      // « Modifier les vecteurs… »: base maps made of a PDF page, whose
      // kept vectors come from filters (Features/pdfVectors)
      edit: map.pdf ? { baseMapId: map.id } : null,
      // debug: the vectors of the checked layers, as text, to the clipboard
      onCopyDebug: vectorImport.vectors?.fileName
        ? () =>
            copyBaseMapVectorsToClipboardService({
              baseMap: map,
              hiddenLayerNames: hiddenNames,
            })
        : null,
      layers,
      onToggleLayer: (name) =>
        setHiddenNames(
          hiddenNames.includes(name)
            ? hiddenNames.filter((n) => n !== name)
            : [...hiddenNames, name]
        ),
      onSetAllLayers: (on) =>
        setHiddenNames(on ? [] : layers.map((layer) => layer.name)),
    };
  }

  // Scissors: cut the 3D scene by the base map — only for the base maps
  // whose « Plan de coupe » is enabled in their properties panel (which
  // also holds the depths). The button is the cut itself, on / off.
  function getClipButton(map) {
    if (!map || !isThreedDisplayed || map.isPhoto || !map.clipping3d?.enabled)
      return null;
    return {
      on: clippingIds.includes(map.id),
      onToggle: () => dispatch(toggleBaseMapClippingIn3d(map.id)),
    };
  }

  // Clip box toggle, next to the scissors while the cut is on: shows /
  // hides the box of the cut and its drag handles (same state as the
  // « Afficher la boîte de coupe » switch of the panel).
  function getClipBoxButton(map) {
    if (!getClipButton(map)?.on) return null;
    const shown = clipBoxIds.includes(map.id);
    return {
      on: shown,
      onToggle: () =>
        dispatch(
          setBaseMapClipBoxShownIn3d({ baseMapId: map.id, shown: !shown })
        ),
    };
  }

  return { getScanButton, getVectorButton, getClipButton, getClipBoxButton };
}
