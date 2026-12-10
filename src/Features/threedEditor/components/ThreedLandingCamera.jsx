import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setPendingLandingCamera3d } from "Features/viewers/viewersSlice";

// Initial 3D camera pose of a Krto configuration (`landing.camera3d`, schema
// in appConfig/utils/resolveAppConfig.js): the landing stores the pose in
// redux (viewers.pendingLandingCamera3d) — possibly before this editor's
// renderer exists — and this component applies it once, without transition,
// as soon as the controls are ready.
// Lives as a child of MainThreedEditor so its re-renders don't re-render the
// parent (same pattern as ThreedInitialFitOnLanding).
export default function ThreedLandingCamera({
  threedEditorRef,
  rendererIsReady,
}) {
  const dispatch = useDispatch();

  // data

  const pendingCamera3d = useSelector((s) => s.viewers.pendingLandingCamera3d);

  // effects

  useEffect(() => {
    if (!rendererIsReady || !pendingCamera3d) return;
    const sceneManager = threedEditorRef.current?.sceneManager;
    const controlsManager = sceneManager?.controlsManager;
    if (!controlsManager?.cameraControls) return;

    controlsManager.applyPoseInstant(pendingCamera3d);
    sceneManager.requestRender?.();
    dispatch(setPendingLandingCamera3d(null));
  }, [rendererIsReady, pendingCamera3d, threedEditorRef, dispatch]);

  return null;
}
