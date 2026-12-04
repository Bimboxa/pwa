import { useEffect } from "react";

import { useDispatch, useSelector } from "react-redux";

import { bumpSnapIndexEpoch } from "Features/threedEditor/threedEditorSlice";

import useVisibleReferencePoints from "./useVisibleReferencePoints";
import { selectSelectedReferencePointId } from "../utils/referencePointSelection";

// Syncs the reference points of the scope → sceneManager.
// referencePointsManager (marks, display preference, selected point). Single
// writer of the manager. The marks are snap vertices (useVertexSnap
// buildIndex): the snap index is refreshed AFTER they are posed.
export default function useSyncReferencePointsThreed({
  threedEditorRef,
  rendererIsReady,
}) {
  const dispatch = useDispatch();

  const visible = useSelector((s) => s.referencePoints.visible);
  const selectedId = useSelector(selectSelectedReferencePointId);
  const points = useVisibleReferencePoints();

  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    const manager = editor.sceneManager?.referencePointsManager;
    if (!manager) return;
    manager.setSelected(selectedId);
    manager.setPoints(points);
    manager.setVisible(visible && points.length > 0);
    editor.renderScene?.();
    dispatch(bumpSnapIndexEpoch());
  }, [threedEditorRef, rendererIsReady, visible, points, dispatch, selectedId]);
}
