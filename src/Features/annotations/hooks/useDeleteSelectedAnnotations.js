import { useCallback, useEffect, useRef } from "react";
import { useDispatch, useStore } from "react-redux";

import { clearSelection } from "Features/selection/selectionSlice";
import { setAnnotationToolbarPosition } from "Features/mapEditor/mapEditorSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { withUndoGroup } from "App/db/undoManager";
import useDeleteMeshes3d from "Features/threedMesh/hooks/useDeleteMeshes3d";

import useDeleteAnnotations from "./useDeleteAnnotations";
import { isAnnotationLabelNodeId } from "../utils/annotationLabelSelection";

// Returns a stable `deleteSelectedAnnotations()`: deletes the whole selection
// (annotations and mailles) right away, without confirmation, as ONE undo
// step — Ctrl+Z brings the selection back, cascaded rows included.
export default function useDeleteSelectedAnnotations() {
  const dispatch = useDispatch();
  const store = useStore();
  const deleteAnnotations = useDeleteAnnotations();
  const deleteMeshes3d = useDeleteMeshes3d();

  const fnsRef = useRef({ deleteAnnotations, deleteMeshes3d });
  useEffect(() => {
    fnsRef.current = { deleteAnnotations, deleteMeshes3d };
  });

  return useCallback(async () => {
    const selectedItems = store.getState().selection.selectedItems ?? [];
    // MESH3D nodes live in db.meshes3d, not db.annotations — routing a maille
    // id through deleteAnnotations would target the wrong table.
    const mesh3dIds = selectedItems
      .filter((item) => item.nodeId && item.nodeType === "MESH3D")
      .map((item) => item.nodeId);
    // ANNOTATION_LABEL items ("label::<id>") are never deletable here: a
    // label is hidden, not deleted (Delete key handlers).
    const annotationIds = selectedItems
      .filter(
        (item) =>
          item.nodeId &&
          item.nodeType !== "MESH3D" &&
          item.type !== "ANNOTATION_LABEL" &&
          !isAnnotationLabelNodeId(item.nodeId)
      )
      .map((item) => item.nodeId);
    if (mesh3dIds.length === 0 && annotationIds.length === 0) return;

    try {
      await withUndoGroup(async () => {
        if (mesh3dIds.length > 0) {
          await fnsRef.current.deleteMeshes3d(mesh3dIds);
        }
        if (annotationIds.length > 0) {
          await fnsRef.current.deleteAnnotations(annotationIds);
        }
      });
      dispatch(clearSelection());
      dispatch(setAnnotationToolbarPosition(null));
    } catch (error) {
      console.error("[useDeleteSelectedAnnotations]", error);
      dispatch(
        setToaster({
          message: "Suppression impossible.",
          severity: "warning",
        })
      );
    }
  }, [dispatch, store]);
}
