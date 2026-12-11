// Typed distance of the « Offset » command (meters): digits and one decimal
// separator. Pure, node-testable.

const MAX_LENGTH = 12;

export function appendToOffsetBuffer(buffer, key) {
  const current = String(buffer ?? "");
  if (current.length >= MAX_LENGTH) return current;
  if (/^[0-9]$/.test(key)) return current + key;
  if (key === "." || key === ",") {
    if (current.includes(".")) return current;
    return `${current || "0"}.`;
  }
  return current;
}

export function sanitizeOffsetBuffer(text) {
  let buffer = "";
  for (const char of String(text ?? "")) {
    buffer = appendToOffsetBuffer(buffer, char);
  }
  return buffer;
}

// Meters, or null when the buffer holds no usable distance.
export function parseOffsetDistance(buffer) {
  const value = Number(String(buffer ?? "").replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function formatOffsetDistance(meters) {
  if (!Number.isFinite(meters)) return "";
  return `${Number(meters.toFixed(3))} m`;
}
