// Default label of a new offset zone: the first free "Z-01", "Z-02"… among
// the zones of the base map. The comparison ignores case and spaces.
const normalize = (label) =>
  String(label ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

export default function getNextOffsetZoneLabel(existingLabels) {
  const used = new Set((existingLabels ?? []).map(normalize).filter(Boolean));
  for (let index = 1; index < 1000; index += 1) {
    const label = `Z-${String(index).padStart(2, "0")}`;
    if (!used.has(label)) return label;
  }
  return "Z-01";
}
