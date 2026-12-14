// Module-level session state of the placement of block instances in the 3D
// editor — same pattern as axesPlacementSessionStore: the snap overlay
// (ThreedBlockInstancePlacementSnapOverlay) writes the snap under the cursor
// on every pointer move, the placement controller reads it when it resolves
// the landing spot.

// { position: Vector3, kind: "VERTEX" | "EDGE" | "GRID" } | null
let lastSnap = null;

export function setBlockInstancePlacementSnap(snap) {
  lastSnap = snap;
}

export function getBlockInstancePlacementSnap() {
  return lastSnap;
}
