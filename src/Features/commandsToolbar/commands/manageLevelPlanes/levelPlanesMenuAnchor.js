// Element the menu of « Gestionnaire des plans de niveau » opens under: the
// command button of the toolbar row, registered by ButtonManageLevelPlanes.
// A plain module variable: the menu is mounted once by the toolbar
// (PopoverManageLevelPlanesFromCommand) and reads it when it opens.
let anchorEl = null;

export function setLevelPlanesMenuAnchor(el) {
  anchorEl = el ?? null;
}

/** The registered button while it is still on screen, else null. */
export function getLevelPlanesMenuAnchor() {
  return anchorEl?.isConnected ? anchorEl : null;
}
