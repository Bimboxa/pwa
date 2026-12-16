import { useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import { bumpBaseMapsLoadTick } from "../threedEditorSlice";

import { getScene3dDisplay3d } from "Features/scene3d/constants/scene3dConstants";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useDisabledBaseMapIds from "Features/baseMaps/hooks/useDisabledBaseMapIds";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

export default function useAutoLoadMapsInThreedEditor({
  threedEditor,
  rendererIsReady,
}) {
  const mainBaseMap = useMainBaseMap();
  // blocks context: the extra base maps are of the main one's family
  const { value: baseMaps = [] } = useBaseMaps({
    filterByBlocksContext: true,
  });
  const store = useStore();
  const dispatch = useDispatch();
  // Folder eye-off of the scope: read through a ref (like visibleIds from
  // the store) so toggling a folder never rebuilds the scene — the live
  // visibility pass (useApplyBaseMapVisibilityIn3d) hides the group.
  const { disabledIds } = useDisabledBaseMapIds();
  const disabledIdsRef = useRef(disabledIds);
  disabledIdsRef.current = disabledIds;

  // A GLB scene swaps its materials between the unlit and the realistic
  // render modes (ImagesManager.syncScene3d): the repair key carries it.
  const isRealisticRenderMode = useSelector((s) =>
    ["REALISTIC", "PHOTOREAL"].includes(s.threedEditor.renderMode)
  );

  const baseMapsKey = baseMaps.map((b) => b.id).join(",");

  // Image eye on, or a « Scène 3D » model shown on its own (« 3D » chip on —
  // see useApplyBaseMapVisibilityIn3d).
  const isExtra = (b, mainId, visibleIds, hiddenScanIds) =>
    b.id !== mainId &&
    !b.isPhoto &&
    (visibleIds.includes(b.id) ||
      (Boolean(b.scene3d) &&
        getScene3dDisplay3d(b) === "MESH" &&
        !hiddenScanIds.includes(b.id))) &&
    !disabledIdsRef.current.has(b.id) &&
    Boolean(b?.image?.imageUrlClient);

  // Full (re)load only on main / project change. Visibility toggles are
  // applied live by useApplyBaseMapVisibilityIn3d (just flips group.visible),
  // so `visibleBaseMapIdsIn3d` is read from the store here instead of being an
  // effect dependency — toggling no longer rebuilds the scene. The currently
  // visible extras are still included so they survive a main-base-map change,
  // which legitimately rebuilds the scene (annotations re-attach).
  // A base map merely ADDED to the project (creation: it is not in the scene
  // yet) leaves the loaded set as it is: no rebuild — the one that follows
  // its selection as main is the only one.
  const lastLoadRef = useRef(null);
  useEffect(() => {
    if (!threedEditor?.loadMaps) return;
    const mainId = mainBaseMap?.id ?? null;
    // No main base map (scope switch onto hidden folders, deselection): the
    // editor instance outlives the scope, so the groups of the previous main
    // must be dropped explicitly. Nothing to do on an empty scene (startup).
    if (!mainId) {
      const imagesMap = threedEditor.sceneManager?.imagesManager?.imagesMap;
      if (Object.keys(imagesMap ?? {}).length === 0) return;
    }
    const state = store.getState().threedEditor;
    const visibleIds = state.visibleBaseMapIdsIn3d || [];
    const hiddenScanIds = state.hiddenScene3dBaseMapIdsIn3d || [];
    const extras = baseMaps.filter((b) =>
      isExtra(b, mainId, visibleIds, hiddenScanIds)
    );
    const ids = baseMaps.map((b) => b.id);
    const targetKey = [mainId, ...extras.map((b) => b.id)].join(",");
    const last = lastLoadRef.current;
    const idsSet = new Set(ids);
    const isAdditionOnly =
      last &&
      last.threedEditor === threedEditor &&
      last.rendererIsReady === rendererIsReady &&
      last.mainId === mainId &&
      last.targetKey === targetKey &&
      last.ids.every((id) => idsSet.has(id));
    lastLoadRef.current = {
      threedEditor,
      rendererIsReady,
      mainId,
      targetKey,
      ids,
    };
    if (isAdditionOnly) return;
    // Opacity is owned by ImagesManager (recorded desired state, applied at
    // mesh attach) — nothing to pass here.
    threedEditor.loadMaps(mainId ? [mainBaseMap, ...extras] : extras);
    dispatch(bumpBaseMapsLoadTick());
  }, [rendererIsReady, mainBaseMap?.id, baseMapsKey]);

  // Repair effect: the first load above can run with an incomplete baseMap —
  // no image url yet (db.files row committed after the baseMaps row during a
  // Krto import) or no scale yet (the creation dialog stores meterByPx null,
  // producing a 0-sized invisible plane) — and the displayed image can change
  // later (active version switch, version transform edit). When the liveQuery
  // re-emits the baseMap, repair the existing group in place —
  // ensureBaseMapLoaded rebuilds the mesh when the image/version changed,
  // applyBaseMapPlacement resizes the plane on a scale change — without
  // rebuilding the scene (annotations attached to the group are untouched).
  // Keyed on the blob url STRING (stable per version thanks to the
  // baseMapsCache in BaseMap.createFromRecord; it changes exactly when the
  // active version or its file changes) + the version transform + meterByPx
  // + the scan content of a scan base map (reload, display toggle) + the
  // point cloud of a base map projected from a local scan.
  const versionKeyOf = (b) => {
    const t = b?.getActiveVersionTransform?.() || {};
    return [
      b?.image?.imageUrlClient ?? "",
      `${t.x ?? 0},${t.y ?? 0},${t.rotation ?? 0},${t.scale ?? 1}`,
      b?.meterByPx ?? "",
      b?.scene3d?.sceneId ?? "",
      b?.scene3d?.display3d ?? "",
      // vertical offset of a GLB model (Reconstruction 3D tool)
      b?.scene3d?.offsetZ ?? "",
      b?.scene3d?.format === "GLB" && isRealisticRenderMode ? "pbr" : "",
      b?.localScan?.resourceId ?? "",
      // « Zmap pour le raycaster » switch of the Scan 3D panel
      b?.localScan?.zMapRaycast === false ? "noray" : "",
    ].join(":");
  };
  const repairKey =
    versionKeyOf(mainBaseMap) +
    "|" +
    baseMaps.map((b) => `${b.id}:${versionKeyOf(b)}`).join(",");

  useEffect(() => {
    if (!threedEditor?.ensureBaseMapLoaded || !rendererIsReady) return;
    if (!mainBaseMap?.id) return;
    const state = store.getState().threedEditor;
    const visibleIds = state.visibleBaseMapIdsIn3d || [];
    const hiddenScanIds = state.hiddenScene3dBaseMapIdsIn3d || [];
    const extras = baseMaps.filter((b) =>
      isExtra(b, mainBaseMap.id, visibleIds, hiddenScanIds)
    );
    [mainBaseMap, ...extras].forEach((bm) => {
      threedEditor.ensureBaseMapLoaded(bm);
      threedEditor.applyBaseMapPlacement(bm);
    });
    dispatch(bumpBaseMapsLoadTick());
  }, [rendererIsReady, mainBaseMap?.id, repairKey]);
}
