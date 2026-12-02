import { Vector3 } from "three";

import getGroundGridFrame from "./getGroundGridFrame";

// Screen distance (px) under which a grid node catches the cursor — the
// vertex snap radius of the 3D editor.
export const GRID_SNAP_THRESHOLD_PX = 12;

// Below this |cos| between the cursor ray and the vertical the grid plane is
// seen edge-on: no node can be picked.
const MIN_RAY_COS = 1e-4;

// Snap of the cursor on the 3D ground grid (3D twin of getGridSnap).
//
// The cursor ray is intersected with the grid plane (horizontal, through the
// frame origin), the hit is rounded to the nearest grid NODE, and that node
// catches the cursor once it is within `thresholdPx` of it ON SCREEN — a
// disc around the node, like a vertex snap; no snap on a line alone.
//
// @param mouseNdc {x, y} — cursor in normalized device coordinates
// @param camera — the rendering camera (perspective or orthographic),
//   matrices up to date
// @param canvasSize {width, height} — px
// @param origin, yawDeg — frame of the grid (getGroundGridFrame)
// @param stepM — cell size (m) of the grid DISPLAYED
// @returns null | { position: Vector3, kind: "GRID" }
export default function getGroundGridSnap3d({
  mouseNdc,
  camera,
  canvasSize,
  origin,
  yawDeg = 0,
  stepM,
  thresholdPx = GRID_SNAP_THRESHOLD_PX,
}) {
  if (!mouseNdc || !camera || !(stepM > 0)) return null;
  if (!(canvasSize?.width > 0) || !(canvasSize?.height > 0)) return null;

  // cursor ray: parallel to the view axis in a parallel projection
  const rayOrigin = new Vector3();
  const rayDir = new Vector3();
  if (camera.isOrthographicCamera) {
    rayOrigin.set(mouseNdc.x, mouseNdc.y, 0).unproject(camera);
    camera.getWorldDirection(rayDir);
  } else {
    rayOrigin.copy(camera.position);
    rayDir
      .set(mouseNdc.x, mouseNdc.y, 0.5)
      .unproject(camera)
      .sub(rayOrigin)
      .normalize();
  }
  if (Math.abs(rayDir.y) < MIN_RAY_COS) return null;

  const frame = getGroundGridFrame({ origin, yawDeg });
  const t = (frame.origin.y - rayOrigin.y) / rayDir.y;
  // behind a perspective camera: nothing (an orthographic ray has no start)
  if (t < 0 && !camera.isOrthographicCamera) return null;
  const hit = rayOrigin.addScaledVector(rayDir, t);

  const d = hit.sub(frame.origin);
  const u = Math.round(d.dot(frame.axisU) / stepM) * stepM;
  const v = Math.round(d.dot(frame.axisV) / stepM) * stepM;
  const node = frame.origin
    .clone()
    .addScaledVector(frame.axisU, u)
    .addScaledVector(frame.axisV, v);

  const projected = node.clone().project(camera);
  if (projected.z < -1 || projected.z > 1) return null;
  const dx = ((projected.x - mouseNdc.x) * canvasSize.width) / 2;
  const dy = ((projected.y - mouseNdc.y) * canvasSize.height) / 2;
  if (Math.hypot(dx, dy) > thresholdPx) return null;

  return { position: node, kind: "GRID" };
}
