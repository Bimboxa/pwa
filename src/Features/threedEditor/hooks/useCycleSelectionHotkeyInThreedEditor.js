import { useEffect } from "react";
import { useDispatch, useStore } from "react-redux";

import {
  setSelectedNode,
  setAnnotationToolbarPosition,
  setAnnotationsToolbarPosition,
} from "Features/mapEditor/mapEditorSlice";
import {
  setSelectedItem,
  setShowAnnotationsProperties,
} from "Features/selection/selectionSlice";
import { clearSubSelection } from "Features/threedEditor/threedEditorSlice";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";

import { getNextPickStackItem } from "Features/selection/services/pickStackStore";
import isEditableTarget from "Features/commandsToolbar/utils/isEditableTarget";

export const THREED_PICK_STACK_VIEWER = "3D";

/**
 * Tab / Shift+Tab walks the selection through the annotations crossed by the
 * last click ray (pickStackStore, recorded by MainThreedEditor's click): the
 * click selects the nearest one, Tab the next one behind it, wrapping. This
 * is how an annotation sharing a face with a bigger one gets selected.
 *
 * Only while the single selected annotation is part of that stack and no
 * drawing tool is armed (Tab then belongs to useDrawingToolHotkeys).
 */
export default function useCycleSelectionHotkeyInThreedEditor() {
  const dispatch = useDispatch();
  const store = useStore();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Tab") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const state = store.getState();
      if (selectPdfEditorOpen(state)) return;
      if (!isThreedFamilyViewerKey(selectEffectiveViewerKey(state))) return;
      if (state.mapEditor.enabledDrawingMode) return;
      if (state.threedEditor.drawingMode.active) return;

      const selectedItems = state.selection.selectedItems;
      if (selectedItems.length !== 1) return;
      const current = selectedItems[0];
      if (current.type !== "NODE" || current.nodeType !== "ANNOTATION") return;

      const next = getNextPickStackItem({
        viewer: THREED_PICK_STACK_VIEWER,
        currentId: current.id,
        direction: e.shiftKey ? -1 : 1,
      });
      if (!next) return;

      // Keep the browser's focus traversal out of the editor.
      e.preventDefault();
      e.stopImmediatePropagation();

      // Same dispatches as a plain click on that annotation.
      const { item, position } = next;
      dispatch(
        setSelectedNode({
          id: item.nodeId,
          nodeId: item.nodeId,
          nodeType: item.nodeType,
          annotationType: item.annotationType,
          listingId: item.listingId,
        })
      );
      dispatch(setSelectedItem(item));
      dispatch(setShowAnnotationsProperties(true));
      dispatch(clearSubSelection());
      if (position) {
        dispatch(setAnnotationToolbarPosition(position));
        dispatch(setAnnotationsToolbarPosition(position));
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [store, dispatch]);
}
