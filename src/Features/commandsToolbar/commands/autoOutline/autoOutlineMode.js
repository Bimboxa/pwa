import { AUTO_LINE_MODE } from "../autoLine/autoLineMode";

// mapEditor.enabledDrawingMode value of « Contour auto » armed from the
// commands toolbar. React-free on purpose: the editors and the helper
// selectors read it without pulling React in.
export const AUTO_OUTLINE_MODE = "AUTO_OUTLINE";

// « Ligne auto » and « Contour auto » behave the same in the 2D editor: the
// candidates flash, Space creates them, Escape drops them then leaves, and a
// click on the plan does nothing.
export const isAutoWallMode = (mode) =>
  mode === AUTO_LINE_MODE || mode === AUTO_OUTLINE_MODE;
