import { useEffect } from "react";
import { useSelector } from "react-redux";

import useToggleModuleEditor from "./useToggleModuleEditor";
import useViewers from "./useViewers";
import { selectIsPluginModuleWithEditor } from "../utils/effectiveViewerKey";
import useTogglePovViewerMode from "Features/pov/hooks/useTogglePovViewerMode";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";
import { selectIsBlankBaseMapPlacementActive } from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";

const isEditableTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
};

// "T" toggles the 2D/3D editor displayed inside the current multi-editor
// module (BaseMaps, Dessin, POV, Zones, Viewer) or plugin module docked
// beside an editor — the left-band selection does not move. Inert in single-editor modules (MESHES, ...), same
// `editors.length > 1` gate as ButtonToggleThreedViewer. Fires upstream only
// (!enabledDrawingMode) so it never contends with the in-draw "T" (arc
// toggle) or LOCALIZED_REPAIR "T" (T-junction).
export default function useToggleThreedViewerHotkey() {
  const toggleModuleEditor = useToggleModuleEditor();
  const togglePovViewerMode = useTogglePovViewerMode();
  const selectedViewerKey = useSelector((s) => s.viewers.selectedViewerKey);
  const viewers = useViewers();
  const isPluginWithEditor = useSelector(selectIsPluginModuleWithEditor);
  const hasEditorToggle =
    viewers.find((v) => v.key === selectedViewerKey)?.editors?.length > 1 ||
    isPluginWithEditor;
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const walkModeActive = useSelector((s) => s.threedEditor.walkMode.active);
  const pdfEditorOpen = useSelector(selectPdfEditorOpen);
  const blankBaseMapPlacementActive = useSelector(
    selectIsBlankBaseMapPlacementActive
  );

  useEffect(() => {
    if (enabledDrawingMode) return undefined;
    // The PDF editor layer covers the editor: no toggle underneath it.
    if (pdfEditorOpen) return undefined;
    // Walk mode owns the keyboard (arrows, Space, letters, P to exit).
    if (walkModeActive) return undefined;
    // The blank page placement owns "T" (page size).
    if (blankBaseMapPlacementActive) return undefined;

    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      if (e.key.toLowerCase() !== "t") return;

      if (selectedViewerKey === "POINT_OF_VIEW") {
        // POV keeps its own editor mode until it migrates to
        // editorKeyByModule (see issue #296).
        togglePovViewerMode();
      } else if (hasEditorToggle) {
        toggleModuleEditor();
      } else {
        // Single-editor modules: no 2D<->3D toggle.
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    enabledDrawingMode,
    pdfEditorOpen,
    walkModeActive,
    blankBaseMapPlacementActive,
    selectedViewerKey,
    hasEditorToggle,
    toggleModuleEditor,
    togglePovViewerMode,
  ]);
}
