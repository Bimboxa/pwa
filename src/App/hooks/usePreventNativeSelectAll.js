import { useEffect } from "react";

import isEditableTarget from "Features/commandsToolbar/utils/isEditableTarget";

// Ctrl/Cmd+A outside a text field would run the browser's native select-all
// and highlight every label of the UI (panels, toolbars, poppers…). The app
// has no use for it: the shortcut is reserved to the editors' own
// « select all ». Only the default action is cancelled — the event still
// reaches the editors' keydown handlers.
export default function usePreventNativeSelectAll() {
  useEffect(() => {
    function onKeyDown(e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key !== "a" && e.key !== "A") return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
