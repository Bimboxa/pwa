import { useEffect } from "react";
import { useDispatch, useStore } from "react-redux";

import { setEnabledDrawingMode } from "Features/mapEditor/mapEditorSlice";
import { COPY_ANNOTATION_STYLE_MODE } from "Features/annotations/constants/copyAnnotationStyleMode";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

/**
 * Escape exits the « Copier le style » brush (armed from
 * ToolbarEditAnnotation) while the 3D editor is displayed (the 2D
 * InteractionLayer owns it in its keydown switch). The selection is kept.
 */
export default function useCopyAnnotationStyleHotkeysInThreedEditor() {
  const dispatch = useDispatch();
  const store = useStore();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName))
        return;

      const state = store.getState();
      if (!isThreedFamilyViewerKey(selectEffectiveViewerKey(state))) return;
      if (state.mapEditor.enabledDrawingMode !== COPY_ANNOTATION_STYLE_MODE)
        return;

      dispatch(setEnabledDrawingMode(null));
      e.stopPropagation();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [store, dispatch]);
}
