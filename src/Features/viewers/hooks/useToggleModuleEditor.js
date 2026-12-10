import { useDispatch, useSelector } from "react-redux";

import { setModuleEditorKey } from "../viewersSlice";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useViewers from "./useViewers";
import {
  switchMapToThreed,
  switchThreedToMap,
} from "../services/syncCamerasOnViewerSwitch";
import { selectEffectiveViewerKey } from "../utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "../utils/threedViewerKeys";
import { isPluginModuleKey } from "Features/plugins/utils/pluginKeys";
import { getActiveMapEditor } from "Features/mapEditor/services/mapEditorRegistry";
import { getActiveBaseMapsGrid } from "Features/baseMapsGrid/services/baseMapsGridRegistry";

// Toggles the 2D/3D editor displayed inside the current multi-editor module
// (Dessin, Zones, Viewer), reusing the MAP <-> THREED camera sync but
// committing the module's editor key instead of the selected module: the
// left-band selection stays put. Generalizes the POV useTogglePovViewerMode
// pattern.
export default function useToggleModuleEditor() {
  const dispatch = useDispatch();

  const moduleKey = useSelector((s) => s.viewers.selectedViewerKey);
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const disable3D = useSelector((s) => s.appConfig.disable3D);
  const basePose = useSelector((s) => s.mapEditor.baseMapPoseInBg);
  const baseMap = useMainBaseMap();
  const viewers = useViewers();

  return function toggleModuleEditor() {
    // Disabled modules are filtered out of `viewers` (e.g. Zones in legacy
    // mode): without an entry there is no valid editor key to commit, so the
    // toggle is a no-op instead of writing the module key as an editor key.
    const module = viewers.find((v) => v.key === moduleKey);
    if (!module) return;

    if (effectiveViewerKey === "THREED") {
      // The module's 2D editor key: the shared "MAP" MainMapEditorV3 instance
      // for every multi-editor module except BASE_MAPS, which displays its own
      // instance. Whichever it is, it is the one registered in
      // mapEditorRegistry (see MainMapEditorV3) and synced by switchThreedToMap.
      // Plugin modules declare no editors (theirs default to the module key,
      // i.e. the plugin's full-screen page): their 2D editor is "MAP".
      const editor2dKey = isPluginModuleKey(moduleKey)
        ? "MAP"
        : (module.editors?.find((e) => !isThreedFamilyViewerKey(e)) ??
          moduleKey);
      switchThreedToMap({
        dispatch,
        baseMap,
        basePose,
        commit: (d) =>
          d(setModuleEditorKey({ moduleKey, editorKey: editor2dKey })),
      });
    } else {
      if (disable3D) return;
      // Plugin module on its full-screen page: no editor to toggle.
      if (isPluginModuleKey(effectiveViewerKey)) return;
      // Base maps grid open over the 2D editor (pinned in the SCOPE module):
      // the editor camera was parked when the grid opened — pose it on the
      // GRID camera first, so the 3D start pose matches what is on screen.
      const gridCamera = getActiveBaseMapsGrid()?.getEditorCameraFromGrid?.();
      if (gridCamera) getActiveMapEditor()?.setCameraMatrix?.(gridCamera);
      switchMapToThreed({
        dispatch,
        baseMap,
        basePose,
        commit: (d) =>
          d(setModuleEditorKey({ moduleKey, editorKey: "THREED" })),
      });
    }
  };
}
