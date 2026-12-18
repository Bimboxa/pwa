// Module-level session state of the "Tourner" (rotate annotation) 3D tool —
// same pattern as rotateBaseMapSessionStore.

// Pivot-phase snap: { position: Vector3, kind: "VERTEX", meshKey } | null,
// then the reference / rotation target snaps.
let lastSnap = null;

// The in-progress rotation (3-click flow):
// {
//   baseMapId,
//   annotationIds,               // carried annotation ids (same base map)
//   pivot: Vector3,              // pivot, world space
//   pivotLocal: {x, y, z},       // pivot, base map LOCAL metres
//   axisFrame: Object3D | null,  // rotation about the vertical off the base
//                                // map normal: horizontal frame at the pivot
//                                // (utils/rotateAxisFrame); null = rotation
//                                // about the base map normal
//   bearingPivot: {x, y, z},     // pivot in the bearing frame (axisFrame,
//                                // else the base map group: = pivotLocal)
//   rootStartPoses: Map<id, {position, rotZ, quaternion, scale}>, // at
//                                // pivot click
//   refPoint: Vector3 | null,    // 2nd click: point fixing the reference axis
//   refBearing: number | null,   // reference bearing in the bearing
//                                // frame's XY (rad)
//   currentPhi: number,          // live rotation angle (rad, about the
//                                // bearing frame's +Z)
//   mousePhiDeg: number | null,  // mouse-driven angle (deg) unwrapped across
//                                // the half turn; currentPhi is its clamp to
//                                // a full turn (unwrapMouseAngleDeg)
//   angleBuffer: "",             // typed `<angle>[*<copies>]` ("45*3",
//                                // degrees — see annotationTransform/utils/
//                                // copyBuffer)
//   ghosts,                      // copy previews (moveCopyGhostsThreed)
//   targetVerts,                 // target-only snap index (carried roots
//   targetAdjacency,             // excluded), built at pivot click, rebuilt
//                                // at reference click + snap index epoch
// } | null
let grab = null;

export function setLastRotateAnnotationSnap(snap) {
  lastSnap = snap;
}

export function getLastRotateAnnotationSnap() {
  return lastSnap;
}

export function setRotateAnnotationGrab(value) {
  grab = value;
}

export function getRotateAnnotationGrab() {
  return grab;
}

export function clearRotateAnnotationGrab() {
  grab = null;
}
