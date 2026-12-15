import { useEffect, useRef } from "react";

import { useDispatch, useStore } from "react-redux";

import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import useDrawingToolsAvailability from "Features/commandsToolbar/hooks/useDrawingToolsAvailability";
import selectActiveThreedTool from "Features/threedDrawing/utils/selectActiveThreedTool";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import armMoveCopyThreedService from "../services/armMoveCopyThreedService";
import startCopyPasteThreedService from "../services/startCopyPasteThreedService";
import { getMoveAnnotationGrab } from "../services/moveAnnotationSessionStore";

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

// Ctrl/Cmd+C in the 3D editor of the Dessin (MAP) module: the selected
// annotations follow the cursor as a copy, each click drops one
// (startCopyPasteThreedService — the « Déplacer » tool with the grab made
// for the user). While the tool already carries annotations, the shortcut
// is its « Copier » option (armMoveCopyThreedService). The 2D copy / paste
// (InteractionLayer) stands down while the 3D editor is displayed.
export default function useCopyAnnotationHotkeyThreed({ annotations }) {
  const dispatch = useDispatch();
  const store = useStore();

  const { showDrawingTools } = useDrawingToolsAvailability();

  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;
  const showDrawingToolsRef = useRef(showDrawingTools);
  showDrawingToolsRef.current = showDrawingTools;

  useEffect(() => {
    function onKeyDown(e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key !== "c" && e.key !== "C") return;
      if (e.repeat || isEditableTarget(e.target)) return;
      // A text selection in the page: the browser copy wins.
      if (window.getSelection?.()?.toString()) return;

      const state = store.getState();
      if (selectPdfEditorOpen(state)) return;
      if (state.viewers.selectedViewerKey !== "MAP") return;
      if (!isThreedFamilyViewerKey(selectEffectiveViewerKey(state))) return;
      if (!showDrawingToolsRef.current) return;
      if (state.threedEditor.drawingMode.active) return;

      const editor = getActiveThreedEditor();
      const activeTool = selectActiveThreedTool(state);
      if (activeTool === "MOVE_ANNOTATION" && getMoveAnnotationGrab()) {
        const grab = getMoveAnnotationGrab();
        if (grab.isRevolutionAxis || grab.isScaleFigure || grab.isPaste) return;
        e.preventDefault();
        armMoveCopyThreedService({ editor, store, dispatch });
        return;
      }
      // Another tool is at work: it keeps the hand.
      if (activeTool && activeTool !== "MOVE_ANNOTATION") return;

      const started = startCopyPasteThreedService({
        editor,
        store,
        dispatch,
        annotations: annotationsRef.current,
      });
      if (started) e.preventDefault();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, store]);
}
