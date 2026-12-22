import { useEffect } from "react";
import { useDispatch, useStore } from "react-redux";

import db from "App/db/db";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerSelectionBack } from "Features/selection/selectionSlice";
import useAnnotationPermissions from "Features/mapEditor/hooks/useAnnotationPermissions";
import useDeleteSelectedAnnotations from "Features/annotations/hooks/useDeleteSelectedAnnotations";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

export default function useDeleteAnnotationOnKeyboardInThreedEditor({
  annotations,
}) {
  const dispatch = useDispatch();
  const store = useStore();
  const { canEditAnnotation } = useAnnotationPermissions({ annotations });
  const deleteSelectedAnnotations = useDeleteSelectedAnnotations();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName))
        return;

      const state = store.getState();
      // The PDF editor layer covers the editor: nothing to delete under it.
      if (selectPdfEditorOpen(state)) return;
      // Effective key, not the raw module key: the shortcut follows the
      // editor actually displayed (e.g. the Dessin module toggled to 3D).
      if (!isThreedFamilyViewerKey(selectEffectiveViewerKey(state))) return;
      // While drawing, the selected annotation is where the line is cut into.
      if (state.threedEditor.drawingMode.active) return;

      // Selected label: Delete hides the label (never deletes the parent
      // annotation), then the selection falls back on the annotation.
      const selectedLabel = state.selection.selectedItems.find(
        (item) => item.type === "ANNOTATION_LABEL"
      );
      if (selectedLabel) {
        const annotationId = selectedLabel.annotationId;
        if (!annotationId || !canEditAnnotation(annotationId)) return;
        e.stopPropagation();
        db.annotations
          .update(annotationId, { showLabel: false })
          .then(() => {
            dispatch(triggerAnnotationsUpdate());
            dispatch(triggerSelectionBack());
          })
          .catch((err) => console.error(err));
        return;
      }

      const selectedNode = state.selection.selectedItems.find(
        (item) => item.type === "NODE"
      );
      const nodeId = selectedNode?.nodeId;
      if (!nodeId) return;

      // Mailles (db.meshes3d) have no ownership guard — the annotation
      // permission check doesn't apply to them.
      const isMesh3d = selectedNode.nodeType === "MESH3D";
      if (!isMesh3d && !canEditAnnotation(nodeId)) return;

      // No confirmation: the whole selection goes at once, Ctrl+Z restores it.
      deleteSelectedAnnotations();
      e.stopPropagation();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [store, dispatch, canEditAnnotation, deleteSelectedAnnotations]);
}
