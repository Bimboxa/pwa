import { useDispatch, useSelector } from "react-redux";

import {
  selectLevelPlanesMenuOpen,
  setLevelPlanesMenuOpen,
} from "../../commandsToolbarSlice";

import PopoverManageLevelPlanes from "Features/levelPlanes/components/PopoverManageLevelPlanes";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";

import { getLevelPlanesMenuAnchor } from "./levelPlanesMenuAnchor";

// Where the menu opens when the command button is not on screen (command run
// from the « Commandes » dialog or a shortcut menu): top of the window,
// centred.
const FALLBACK_TOP_PX = 96;
const FALLBACK_HALF_WIDTH_PX = 160;

// Menu of « Gestionnaire des plans de niveau » (MANAGE_LEVEL_PLANES), mounted
// once by the toolbar and opened through the slice
// (commandsToolbar.levelPlanesMenuOpen), under the command button
// (levelPlanesMenuAnchor). Rendered only while open: it resolves the
// annotations of the base map.
export default function PopoverManageLevelPlanesFromCommand() {
  const dispatch = useDispatch();

  // data

  const open = useSelector(selectLevelPlanesMenuOpen);
  const { isReadOnly } = useReadOnlyScope();

  // render

  if (!open) return null;
  return (
    <PopoverManageLevelPlanes
      open
      anchorEl={getLevelPlanesMenuAnchor()}
      anchorPosition={{
        top: FALLBACK_TOP_PX,
        left: Math.max(0, window.innerWidth / 2 - FALLBACK_HALF_WIDTH_PX),
      }}
      readOnly={isReadOnly}
      onClose={() => dispatch(setLevelPlanesMenuOpen(false))}
    />
  );
}
