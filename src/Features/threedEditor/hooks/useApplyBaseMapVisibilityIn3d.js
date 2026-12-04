import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import { BASE_MAPS_SCAN_MODE } from "Features/baseMaps/constants/baseMapsScanMode";
import { getScene3dDisplay3d } from "Features/scene3d/constants/scene3dConstants";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useDisabledBaseMapIds from "Features/baseMaps/hooks/useDisabledBaseMapIds";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useRevolutionAxisLinkedBaseMapIdsIn3d from "Features/revolutionAxes/hooks/useRevolutionAxisLinkedBaseMapIdsIn3d";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import selectHideBaseMapImagesIn3d from "Features/threedEditor/utils/selectHideBaseMapImagesIn3d";

// Mirrors `state.threedEditor.visibleBaseMapIdsIn3d` (image-eye toggle),
// `state.threedEditor.annotationsModeByBaseMapIdIn3d` (per-basemap annotation
// display) and `state.threedEditor.hiddenScene3dBaseMapIdsIn3d` (scan mesh
// "3D" button) to the 3D scene by toggling visibility flags — no scene reload.
//
// The image (meshWrap), the scan (scanWrap) and the annotations are decoupled:
//   - the basemap group is loaded + kept visible whenever the basemap
//     "participates" (its image OR its annotations should show),
//   - the image (meshWrap) is shown only when the eye is on,
//   - the scan (scanWrap) follows its own "3D" button, NOT the image eye: a
//     base map shows its 3D model while its image is hidden, and takes part
//     in the scene for that model alone (the "3D" button and the bottom bar
//     « Scan 3D » mode are the ways to hide it),
// so a basemap's annotations can render even while its image is hidden.
//
// A basemap shown for the first time is lazily created once, then cached so
// subsequent toggles are a cheap flag flip. The main (selected) basemap always
// participates (its group stays loaded) but its image can be hidden through
// `hideMainBaseMapImageIn3d`. Mounted once from MainThreedEditor, same pattern
// as useApplyBaseMapOpacityIn3d.
//
// Base maps of the listings disabled for the scope (folder eye-off,
// scope.baseMapsSettings.disabledListingIds) never participate, whatever
// their persisted toggles say (see useDisabledBaseMapIds).
// A loaded group whose folder gets disabled is hidden live, no scene reload.
//
// `rendererIsReady` MUST be a dependency: when the baseMaps resolve BEFORE the
// editor exists, every pass here is a no-op (no imagesManager) — without it,
// the pass that follows the editor creation never runs, useAutoLoadMaps
// creates the groups with their images visible by default and nothing hides
// them until an unrelated dep changes (startup flash of the baseMap images).
export default function useApplyBaseMapVisibilityIn3d({
  rendererIsReady,
} = {}) {
  const dispatch = useDispatch();

  const visibleIds = useSelector((s) => s.threedEditor.visibleBaseMapIdsIn3d);
  const annotationsModeByBaseMapId = useSelector(
    (s) => s.threedEditor.annotationsModeByBaseMapIdIn3d
  );
  // Global "Masquer les fonds de plan" switch: hides every basemap image
  // while keeping the groups (and their annotations) rendered.
  // The global image mode NONE (viewers.baseMapsImageMode, "Fonds de plan"
  // module panel) hides them the same way.
  const hideBaseMaps = useSelector(selectHideBaseMapImagesIn3d);
  // Bottom bar « Scan 3D » explicitly set to Masqué: the « Scène 3D » meshes
  // too (never chosen = null keeps them; the local point clouds follow the
  // mode in ImagesManager).
  const scanMode = useSelector((s) => s.viewers.baseMapsScanMode);
  const scansHidden = scanMode === BASE_MAPS_SCAN_MODE.NONE;
  // Points / Réaliste: a base map projected from a local scan takes part in
  // the 3D scene for its point cloud alone (« Scan » chip on), even with its
  // image and annotations off — the image plane would hide the points.
  // (the « Zmap » height map meshes count the same way)
  const zMapShown = useSelector((s) => s.viewers.baseMapsZMapVisible);
  const localScansShown =
    scanMode === BASE_MAPS_SCAN_MODE.POINTS ||
    scanMode === BASE_MAPS_SCAN_MODE.SPLAT ||
    Boolean(zMapShown);
  // Opt-out image eye of the main basemap (base maps list / top bar selector).
  const hideMainImage = useSelector(
    (s) => s.threedEditor.hideMainBaseMapImageIn3d
  );
  // Scan base maps whose scan is hidden (« Scan » chip of the base maps
  // list): « Scène 3D » mesh or local point cloud.
  const hiddenScanIds = useSelector(
    (s) => s.threedEditor.hiddenScene3dBaseMapIdsIn3d
  );
  const mainBaseMap = useMainBaseMap();
  // blocks context: the extra base maps are of the main one's family.
  // Hidden folders included: their already loaded groups must be seen by the
  // pass below to be hidden (isDisabled).
  const { value: baseMaps = [] } = useBaseMaps({
    filterByBlocksContext: true,
    includeDisabledListings: true,
  });
  const { disabledIds, disabledKey } = useDisabledBaseMapIds();
  // Main base map = plan view of revolution axes: the base maps their
  // profiles are drawn on participate for those annotations alone (see
  // useAutoLoadAnnotationsInThreedEditor) — group shown, image as its eye
  // says.
  const { baseMapIds: axisLinkedBaseMapIds } =
    useRevolutionAxisLinkedBaseMapIdsIn3d();

  const visibleKey = (visibleIds || []).join(",");
  const hiddenScanKey = (hiddenScanIds || []).join(",");
  const annotationsModeKey = Object.entries(annotationsModeByBaseMapId || {})
    .map(([id, mode]) => `${id}:${mode}`)
    .join(",");
  const baseMapsKey = baseMaps.map((b) => b.id).join(",");

  useEffect(() => {
    const editor = getActiveThreedEditor();
    const imagesManager = editor?.sceneManager?.imagesManager;
    if (!imagesManager) return;

    const mainId = mainBaseMap?.id ?? null;
    const visible = new Set(visibleIds || []);
    const annoModes = annotationsModeByBaseMapId || {};
    const hiddenScan = new Set(hiddenScanIds || []);
    const axisLinked = new Set(axisLinkedBaseMapIds);

    // Single batch: the desired states are recorded in one pass (even for
    // groups not created yet — ImagesManager applies them at creation, so a
    // basemap loaded later never flashes its image before being hidden).
    const groupVisibleById = {};
    const imageVisibleById = {};
    const scanVisibleById = {};
    baseMaps.forEach((bm) => {
      const eyeOn = bm.id === mainId ? !hideMainImage : visible.has(bm.id);
      const annoOn =
        bm.id === mainId ||
        (annoModes[bm.id] && annoModes[bm.id] !== "NONE") ||
        axisLinked.has(bm.id);
      const isDisabled = disabledIds.has(bm.id);
      const localScanOn =
        localScansShown && Boolean(bm.localScan) && !hiddenScan.has(bm.id);
      // « Scène 3D » model displayed as a mesh, « 3D » chip on.
      const scene3dOn =
        Boolean(bm.scene3d) &&
        getScene3dDisplay3d(bm) === "MESH" &&
        !hiddenScan.has(bm.id) &&
        !scansHidden;
      const shouldParticipate =
        !isDisabled && (eyeOn || annoOn || localScanOn || scene3dOn);

      if (shouldParticipate) {
        if (!imagesManager.hasTexturedImageObject(bm.id)) {
          editor.ensureBaseMapLoaded(bm);
        }
        groupVisibleById[bm.id] = true;
        imageVisibleById[bm.id] = eyeOn && !hideBaseMaps;
        // The 3D model does not follow the image eye — the model alone,
        // without the image plane under it.
        scanVisibleById[bm.id] = !hiddenScan.has(bm.id) && !scansHidden;
      } else {
        groupVisibleById[bm.id] = false;
      }
    });
    imagesManager.setBaseMapVisibilities({
      groupVisibleById,
      imageVisibleById,
      scanVisibleById,
    });
    editor.renderScene?.();
    // Hidden objects are out of the snap indexes (buildIndex): a flag flip
    // changes what is snappable without any scene reload, so the indexes are
    // resynced here — after the flags are applied (same ordering rule as the
    // axes helper in MainThreedEditor). The rebuild only runs for the tools
    // currently holding an index.
    dispatch(bumpSnapIndexEpoch());
  }, [
    dispatch,
    rendererIsReady,
    visibleKey,
    hiddenScanKey,
    annotationsModeKey,
    axisLinkedBaseMapIds,
    disabledKey,
    mainBaseMap?.id,
    baseMapsKey,
    hideBaseMaps,
    hideMainImage,
    scansHidden,
    localScansShown,
  ]);
}
