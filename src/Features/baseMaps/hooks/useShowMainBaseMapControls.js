import { useSelector } from "react-redux";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isBusinessObjectsModuleKey } from "Features/businessObjects/utils/businessObjectModuleKeys";
import { isPluginModuleKey } from "Features/plugins/utils/pluginKeys";

import useHasNoBaseMap from "./useHasNoBaseMap";

// Whether the controls of the main base map (SectionMainBaseMapControls) show
// in the current module / displayed editor. Module-driven: the Dessin and
// BaseMaps and Infos modules keep them whichever editor (2D/3D) they display
// (Infos: selector only, see SectionMainBaseMapControls); POV and the
// Ouvrages modules only while they display the map editor; the plugin
// modules while docked beside an editor (2D/3D), like Dessin; the 3D recap
// and Maillage modules never. Hidden while the create-baseMap overlay is open
// (the baseMap-related controls are meaningless there) and while the scope
// has no base map at all: nothing to select, the "no base map" hint of the
// editors (NoBaseMapHint) is the only way forward.
export default function useShowMainBaseMapControls() {
  const viewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const effectiveViewerKey = useSelector(selectEffectiveViewerKey);
  const isCreatingBaseMap = useSelector(
    (s) => s.mapEditor.showCreateBaseMapSection
  );
  const hasNoBaseMap = useHasNoBaseMap();

  const isPovMap =
    viewerKey === "POINT_OF_VIEW" && effectiveViewerKey === "MAP";
  const isBusinessObjectsMap =
    isBusinessObjectsModuleKey(viewerKey) && effectiveViewerKey === "MAP";
  // Plugin module docked beside the shared editors — not its full page, where
  // the effective key stays the module key and no editor shows.
  const isPluginWithEditor =
    isPluginModuleKey(viewerKey) &&
    (effectiveViewerKey === "MAP" || effectiveViewerKey === "THREED");

  return (
    !isCreatingBaseMap &&
    !hasNoBaseMap &&
    (viewerKey === "MAP" ||
      viewerKey === "BASE_MAPS" ||
      isPovMap ||
      viewerKey === "COMMENTS" ||
      isBusinessObjectsMap ||
      isPluginWithEditor)
  );
}
