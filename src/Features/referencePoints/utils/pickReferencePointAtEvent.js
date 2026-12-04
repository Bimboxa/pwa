// Reference point under a pointer event in the 3D editor (screen-space pick
// of sceneManager.referencePointsManager): { id, point, position } | null.
// `rect`: bounding rect of the WebGL canvas.
export default function pickReferencePointAtEvent(sceneManager, event, rect) {
  const manager = sceneManager?.referencePointsManager;
  const camera = sceneManager?.camera;
  if (!manager || !camera || !rect?.width || !rect?.height) return null;
  const ndc = {
    x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
    y: -((event.clientY - rect.top) / rect.height) * 2 + 1,
  };
  return manager.pickAt(ndc, camera, {
    width: rect.width,
    height: rect.height,
  });
}
