import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

// Whether « Déplacer le repère local » of a block is armed AND the 3D editor
// is shown (the frame placement tool with `axesPlacementMode.blockId`): the
// drawing helper (popper / Dessin panel) then shows its own body
// (SectionBlockLocalFramePlacementHelper), in every module — no bottom
// toolbar for it.
export function selectIsBlockLocalFramePlacementActive(state) {
  const mode = state.threedEditor.axesPlacementMode;
  return (
    Boolean(mode.active && mode.blockId) &&
    isThreedFamilyViewerKey(selectEffectiveViewerKey(state))
  );
}
