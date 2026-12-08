import IconMoveBaseMapNormal from "Features/icons/IconMoveBaseMapNormal";

import { setMoveBaseMapNormalModeActive } from "Features/threedEditor/threedEditorSlice";

import createBaseMapPlacementCommand from "../../utils/createBaseMapPlacementCommand";

// « Translater le fond de plan selon sa normale » (3D): variant of the move
// base map mode constrained to the normal of the base map plane — 1st click
// grabs a point of the base map, 2nd click designates a point of the final
// plane.
export default createBaseMapPlacementCommand({
  key: "MOVE_BASE_MAP_NORMAL",
  usesSelection: false,
  label: "Translater le fond de plan selon sa normale",
  Icon: IconMoveBaseMapNormal,
  getActive: (ctx) => ctx.moveBaseMapModeActive && ctx.moveBaseMapNormalOnly,
  setActive: setMoveBaseMapNormalModeActive,
});
