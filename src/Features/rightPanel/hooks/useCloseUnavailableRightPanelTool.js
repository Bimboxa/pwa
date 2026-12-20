import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setSelectedMenuItemKey } from "../rightPanelSlice";

import { VIEWER_MODE_TOOL_KEYS } from "./useRightPanelTools";

// Closes the open tool panel when its tool leaves the tools list:
// viewer-restricted tools when the module changes, tools disabled from the
// Configuration dialog (scopeConfig). Keys without a `viewers` constraint
// (incl. panels opened programmatically, e.g. NODE_FORMAT) are left untouched.
// Shared by the desktop band (VerticalMenuRightPanel) and the phone layout
// (LayoutMobile); `toolsByKey` comes from useRightPanelTools.
export default function useCloseUnavailableRightPanelTool(toolsByKey) {
  const dispatch = useDispatch();

  // data

  const selectedKey = useSelector((s) => s.rightPanel.selectedMenuItemKey);
  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);

  // helpers

  const selectedToolScopeDisabled = Boolean(
    toolsByKey[selectedKey]?.scopeDisabled
  );

  // effect

  useEffect(() => {
    const selectedTool = toolsByKey[selectedKey];
    const viewerMismatch =
      selectedTool?.viewers &&
      !selectedTool.viewers.includes(selectedViewerKey);
    // Shared viewer link: any panel other than "Capture" / "Export" is
    // closed, including the ones opened programmatically (e.g. "Propriétés"
    // on an annotation click).
    const viewerModeMismatch =
      viewerMode && selectedKey && !VIEWER_MODE_TOOL_KEYS.has(selectedKey);
    if (viewerMismatch || selectedToolScopeDisabled || viewerModeMismatch) {
      dispatch(setSelectedMenuItemKey(null));
    }
  }, [selectedKey, selectedViewerKey, selectedToolScopeDisabled, viewerMode]);
}
