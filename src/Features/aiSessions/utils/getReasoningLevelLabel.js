// Display name of a relay reasoning level ({ id: "flash"|"low"|"medium"|
// "high", label, model }), as a "power" scale: Faible / Moyen / Élevé /
// Extra. An unknown id falls back to the relay's own label.
const LABEL_BY_ID = {
  flash: "Faible",
  low: "Moyen",
  medium: "Élevé",
  high: "Extra",
};

export default function getReasoningLevelLabel(level) {
  if (!level) return "";
  return LABEL_BY_ID[level.id] ?? level.label ?? level.id ?? "";
}
