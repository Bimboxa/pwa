import { useState, useCallback, useEffect } from "react";
import { useDispatch, useStore } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { clearSelection } from "Features/selection/selectionSlice";
import { setAnnotationToolbarPosition } from "Features/mapEditor/mapEditorSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";

import db from "./db";
import { undo, redo, canUndo, canRedo } from "./undoManager";

// Predicates of the editors that own CTRL-Z for now (a drawing with placed
// points: CTRL-Z pops the last one, see InteractionLayer). While one of them
// answers true, the global db undo / redo stays out of the way.
const undoBlockers = new Set();

export function registerUndoBlocker(isBlocking) {
  undoBlockers.add(isBlocking);
  return () => undoBlockers.delete(isBlocking);
}

function isUndoBlocked() {
  for (const isBlocking of undoBlockers) {
    try {
      if (isBlocking()) return true;
    } catch (error) {
      console.warn("[useUndo] undo blocker failed", error);
    }
  }
  return false;
}

// Drops a selection pointing at rows the undo / redo just removed (an
// annotation whose creation was undone, a deletion redone…).
async function hasStaleSelection(selectedItems) {
  const nodes = (selectedItems ?? []).filter((item) => item?.nodeId);
  if (nodes.length === 0) return false;
  const isMesh3d = (item) => item.nodeType === "MESH3D";
  const annotationIds = [
    ...new Set(
      nodes
        .filter((item) => !isMesh3d(item) && item.nodeType === "ANNOTATION")
        .map((item) => item.nodeId)
    ),
  ];
  const mesh3dIds = [
    ...new Set(nodes.filter(isMesh3d).map((item) => item.nodeId)),
  ];
  const [annotations, meshes3d] = await Promise.all([
    annotationIds.length ? db.annotations.bulkGet(annotationIds) : [],
    mesh3dIds.length ? db.meshes3d.bulkGet(mesh3dIds) : [],
  ]);
  return [...annotations, ...meshes3d].some((row) => !row || row.deletedAt);
}

export default function useUndo() {
  const dispatch = useDispatch();
  const store = useStore();
  const [, forceRender] = useState(0);

  const run = useCallback(
    async (action, errorMessage) => {
      try {
        const entry = await action();
        if (!entry) return;
        // Consumers keyed on the Redux tick (legend, procedures, 3D…) follow
        // the restored rows like any other edit.
        dispatch(triggerAnnotationsUpdate());
        if (await hasStaleSelection(store.getState().selection.selectedItems)) {
          dispatch(clearSelection());
          dispatch(setAnnotationToolbarPosition(null));
        }
      } catch (error) {
        console.error("[useUndo]", error);
        dispatch(setToaster({ message: errorMessage, severity: "warning" }));
      } finally {
        forceRender((n) => n + 1);
      }
    },
    [dispatch, store]
  );

  const handleUndo = useCallback(
    () => run(undo, "Impossible d'annuler cette action."),
    [run]
  );
  const handleRedo = useCallback(
    () => run(redo, "Impossible de rétablir cette action."),
    [run]
  );

  // Keyboard shortcuts: CTRL-Z / CTRL-SHIFT-Z (CMD on macOS)
  useEffect(() => {
    function onKeyDown(e) {
      const isMeta = e.metaKey || e.ctrlKey;
      // With SHIFT held the key comes as "Z".
      if (!isMeta || e.altKey || e.key?.toLowerCase() !== "z") return;
      // Several editors are mounted at once (each one calls this hook): one
      // key press is one undo.
      if (e.undoHandled) return;
      e.undoHandled = true;

      // Let text fields keep their native undo/redo.
      if (
        ["INPUT", "TEXTAREA"].includes(e.target?.tagName) ||
        e.target?.isContentEditable
      ) {
        return;
      }
      const state = store.getState();
      // While the PDF editor layer covers the editor, CTRL-Z would revert a
      // write the user cannot see (document links are not undoable anyway).
      if (selectPdfEditorOpen(state)) return;
      // A drawing with placed points owns CTRL-Z (it pops the last point).
      // An armed tool with nothing placed yet does not: CTRL-Z right after a
      // commit undoes the annotation just drawn.
      if (state.threedEditor?.drawingMode?.inProgressPolyline?.length > 0) {
        return;
      }
      if (isUndoBlocked()) return;

      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, store]);

  return {
    undo: handleUndo,
    redo: handleRedo,
    canUndo: canUndo(),
    canRedo: canRedo(),
  };
}
