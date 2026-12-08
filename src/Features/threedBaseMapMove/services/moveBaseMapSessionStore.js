// Module-level session state of the "Déplacer" (move base map) 3D tool,
// shared between the overlay (writes the live snap on pointermove) and the
// pointer handlers (read it on click) — same pattern as lastSnapStore
// (threedDrawing).

// { position: Vector3, kind: "VERTEX" | "EDGE" | "PLANE" | "AXIS" | "FREE",
//   meshKey?, baseMapId?, axisA?, axisB?, axis? ("X" | "Y" | "Z" of an AXIS
//   snap — Shift ortho lock), target?: Vector3 (normal variant: the snapped
//   point of the final plane, `position` being its projection on the normal
//   through the grabbed point) } | null
let lastSnap = null;

// The in-progress grab:
// {
//   baseMapId,
//   startWorld: Vector3,         // grabbed point, world space
//   groupStartPosition: Vector3, // base map group position at grab time
//   normal: Vector3 | null,      // normal variant: world normal of the
//                                // base map plane the move is locked on
//   followers,                   // revolution family following live (plan
//                                // axis root / sibling elevations —
//                                // revolutionFollowers)
//   targetVerts,                 // target-only snap index (carried subtree
//   targetAdjacency,             // + followers excluded), built at grab time,
//                                // rebuilt at each snap index epoch
// } | null
let grab = null;

export function setLastMoveSnap(snap) {
  lastSnap = snap;
}

export function getLastMoveSnap() {
  return lastSnap;
}

export function setMoveGrab(value) {
  grab = value;
}

export function getMoveGrab() {
  return grab;
}

export function clearMoveGrab() {
  grab = null;
}
