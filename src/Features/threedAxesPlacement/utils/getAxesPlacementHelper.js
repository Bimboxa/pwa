import { getBlockLocalFrameHelperName } from "Features/blocks/utils/blockLocalFrameWorld";

// The in-scene axes helper the placement tool poses live: the user frame
// helper (sceneManager.axes), or — `blockId` given — the helper of that
// block's local frame (« Repère local », blocks/ThreedBlockLocalFrames).
// Both are world-parented AxesHelpers turned around world Y.
export default function getAxesPlacementHelper(editor, blockId) {
  const sceneManager = editor?.sceneManager;
  if (!sceneManager) return null;
  if (!blockId) return sceneManager.axes ?? null;
  return (
    sceneManager.scene?.getObjectByName(
      getBlockLocalFrameHelperName(blockId)
    ) ?? null
  );
}
