// Default label of a new level plane: the first free "PN-01", "PN-02"… among
// the level planes of the scope. The comparison ignores case and spaces.
const normalize = (label) =>
  String(label ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

export default function getNextLevelPlaneLabel(existingLabels) {
  const used = new Set((existingLabels ?? []).map(normalize).filter(Boolean));
  for (let index = 1; index < 1000; index += 1) {
    const label = `PN-${String(index).padStart(2, "0")}`;
    if (!used.has(label)) return label;
  }
  return "PN-01";
}
