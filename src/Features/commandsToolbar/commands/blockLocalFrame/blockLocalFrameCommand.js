import IconBlockLocalFrame from "Features/icons/IconBlockLocalFrame";

import { BLOCK_LOCAL_FRAME_LABEL } from "Features/blocks/utils/blockLocalFrame";

import { EDITOR_3D } from "../../constants/commandEditors";
import { NOT_OFFERED_STATE } from "../../utils/getCommandState";
import ButtonBlockLocalFrame from "./ButtonBlockLocalFrame";

// « Repère local » (3D, Features/blocks): the local frame of a block — the
// frame an instance lays on its insertion point (origin under the cursor, X
// axis along the instance's). Only offered while the main base map is a
// blocks base map (« Edition d'un bloc »). Its button opens a menu: show /
// hide the frames in the scene, move the frame of a block (the 2-click tool
// of « Orienter le repère », Features/threedAxesPlacement) or put it back on
// the bounding box of the block. `active` while the frames are shown or one
// is being moved.
export default {
  key: "BLOCK_LOCAL_FRAME",
  usesSelection: false,
  // a display toggle next to « Afficher le repère »: kept on a selection
  keepOnSelection: true,
  label: BLOCK_LOCAL_FRAME_LABEL,
  Icon: IconBlockLocalFrame,
  editors: [EDITOR_3D],
  Button: ButtonBlockLocalFrame,
  getState(ctx) {
    if (!ctx.baseMap?.isBlocksBaseMap) return NOT_OFFERED_STATE;
    return {
      enabled: true,
      active:
        Boolean(ctx.blockLocalFrameVisible) ||
        Boolean(ctx.axesPlacementModeActive && ctx.axesPlacementBlockId),
    };
  },
};
