// Axis of the user frame a plane drawn / placed in 3D is normal to — "Z" lays
// it flat, "X" / "Y" stand it up — or "AUTO": the tool detects the plane
// (under the cursor for a blank page, the one most facing the view for a
// rectangle). Cycled with N (RowNormalAxisToggle).
export const NORMAL_AXES = ["AUTO", "Z", "X", "Y"];

export const NORMAL_AXIS_LABELS = { AUTO: "Auto", X: "X", Y: "Y", Z: "Z" };

export const nextNormalAxis = (axis) =>
  NORMAL_AXES[(NORMAL_AXES.indexOf(axis) + 1) % NORMAL_AXES.length];
