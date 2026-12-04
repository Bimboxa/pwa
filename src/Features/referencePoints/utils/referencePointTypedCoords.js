// Typed coordinates of the 3D placement tool: buffers { x, y, z } of USER
// coordinates (Z up) typed after the X / Y / Z keys. A parsable buffer locks
// that coordinate of the point being placed.

const USER_TO_WORLD = { x: "x", y: "z", z: "y" };
const AXES = ["x", "y", "z"];

// "1.25" / "-0,8" → number; null while empty or only a sign / separator.
export function parseCoordBuffer(buffer) {
  if (!buffer) return null;
  const normalized = String(buffer).replace(",", ".");
  if (normalized === "-" || normalized === "." || normalized === "-.") {
    return null;
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

// Buffer after one key: digits and one separator append, "-" flips the sign,
// "Backspace" erases. Null when the key is not a buffer key.
export function applyCoordBufferKey(buffer, key) {
  const current = buffer ?? "";
  if (key === "-") {
    return current.startsWith("-") ? current.slice(1) : `-${current}`;
  }
  if (key === "Backspace") return current.slice(0, -1);
  if (/^[0-9]$/.test(key)) return current + key;
  if (key === "." || key === ",") {
    return current.includes(".") ? current : `${current}.`;
  }
  return null;
}

export function hasTypedCoord(buffers) {
  return AXES.some((axis) => parseCoordBuffer(buffers?.[axis]) !== null);
}

// World position {x, y, z} of the point to place: `position` (world, the
// target under the cursor — may be null) with every typed user coordinate
// forced. Null when a coordinate is neither typed nor given by the cursor.
export function applyTypedCoordsToWorld(position, buffers) {
  const world = position
    ? { x: position.x, y: position.y, z: position.z }
    : { x: null, y: null, z: null };
  AXES.forEach((axis) => {
    const value = parseCoordBuffer(buffers?.[axis]);
    if (value !== null) world[USER_TO_WORLD[axis]] = value;
  });
  return [world.x, world.y, world.z].every(Number.isFinite) ? world : null;
}
